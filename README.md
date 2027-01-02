# Cerberus

*Working title. An early build. No licence has been chosen yet, so all rights are reserved for now.*

Cerberus is a place to play stories inside a world that keeps moving. One
narrator plays everyone except you. Two more heads, Evil and Chaos, will sit on
the narrator's shoulders and change how events go, so the same beats stop
repeating. Stories in the same world will affect each other.

## Where the build is

Version 1 is built in steps. Each one is finished and tested before the next.

| Step | What it adds | State |
| --- | --- | --- |
| 1 | The play screen: a narrator you can talk to, with scenes, cast, dice, other versions of a reply, editing and undo | Built. Starts on Windows and reaches a real AI |
| 2 | Memory you can read and fix | Built. Played three times with a real AI. The third run passed its own test: 50 of 50 answers marked right, three of them right for a story that had moved on, no death or date contradicted |
| 3 | Conditions, phases, rules for liars, rumours, Insight, and one slow-burn Knife | Built. Both of its tests were played once with a real AI and missed their bar: every count made by code was right, and the misses were traced to the tests themselves and to one gap in the app (a narrator made up what a proof showed). Both are fixed and wait to be played again |
| 3b | Quests: debts, promises and goals, each asked about before it is closed | Built. Played once with a real AI and passed: 9 of 9 listed, 4 of 4 asked about when the story finished them, none closed without a yes |
| 4 | Evil and Chaos: two heads that change what happens, from material you wrote | Built. The count test was played once with a real AI and passed: ideas from material repeated 4 times in 20, from a blank page 14 in 20. The blind replay was played and waits for the owner to read it |
| 5 | A world that moves: news that travels in rings, plots, approval of big changes, and a second story the app plays | Built. The shared world test was played once with a real AI and missed its bar. It found real faults, which are fixed: the aftermath of a big change got out before the change was allowed, talk the app started was crowded out by chatter, and something only spoken of was never made fact when the story showed it. It waits to be played again |
| 6 | Playing from a phone or another computer: a tunnel, a login that locks out guessers, keys that stay on the PC | Built, with a script standing in for the tunnel program. Not yet tried with the real tunnel or a real phone |
| 7 | A new look for every screen, on a PC and on a phone | Every screen is rebuilt in the look the owner picked, "Only the words", and every test passes on it. The owner looked at pictures of it and asked for two changes, which are built: the story in rows with each speaker's picture, and a red wipe between pages. The owner has not yet tried it running and signed it off |
| The scene tracker | The scene kept up to date from what the story shows: the time, the place, the weather, who is here and what can be seen of each person. One more page for the whole world | Built. Its own test passed once with a real AI; not yet played in a story of the owner's |
| One window | Cerberus as one window of its own, opened from a shortcut with no console. The story server, the door for other devices, the tunnel and search by meaning run hidden behind it, and start and stop with it | Built. Its tests pass on Linux, and on a Windows machine of GitHub's, where the installer was also made, installed and opened. Opened once on the owner's PC, as a separate copy with empty worlds. Not yet played there |
| Voices | Reading a reply aloud from any line: a play button at the corner of each row, each person in a voice of their own, the rest in the Narrator's. ElevenLabs, Google's Gemini voices (the custom ones you made too, and making new ones), or a voice program on your PC | Built, off until switched on. Tested with a stand-in voice service and a pretend voice only. No real voice service has been asked anything yet, so how it sounds is untried |
| Pictures | Portraits on a person's page and pictures under replies, drawn by ComfyUI on this PC or another computer, with Anima, Moss Image or a workflow of your own | Built, off until ComfyUI's address is saved. Its tests use a pretend ComfyUI; `npm run picture-test` drew four pictures with a real one. No real AI has described a moment for it yet |
| First launch | What a new player meets: three steps in place of an empty list (an AI, a look, a world), a guide inside the app to what Cerberus does, and two more worlds to begin in, each with people, places and plots already moving | Built. Never shown to a copy that already has worlds. Its tests pass, with the scripted stand-in. The two new worlds have not been played with a real AI, and the owner has seen none of it |
| Getting it running on a new PC | A check before the first start that says in plain words what a PC is missing and how to get it, and steps for someone who has never had Cerberus | Built. Tried on a Windows machine of GitHub's, from the ZIP to the open window. Not yet tried on a new PC |
| The look-over | Every screen of the combined app read on a PC and on a phone, in Black and in two dark and two light themes, after eight pieces of work had each added screens without seeing the others' | Done once. Settings has a clear order and a list at its top, the words under the line and the lists of pages are grouped, and uneven wording and spacing were mended. No feature works differently. Looked at in pictures taken by a test browser, not yet by the owner and not on a real phone |
| Comfort | Reading and playing with more ease, in every theme: bigger letters, more room in the text, one easy typeface, less motion, a thick line round what Tab has reached, finding your way without a mouse, and what a screen reader is told as a reply is written | Built. Nothing looks different until a choice is made; "Skip to the page" and telling a screen reader when a reply starts and ends are always there. Its tests pass in a test browser: at twice the size with the most room no page runs off the side of a PC or a phone. No real screen reader has read it yet, and the owner has not seen it |

## Start it

### On a PC that has never had it

You need Windows 10 or 11, about 2 GB of room, and the internet for the first
start.

1. **Get Node.js**, the free program Cerberus runs on, unless the PC has it
   already. Go to <https://nodejs.org/en/download>, press "Windows Installer
   (.msi)", open what it fetched, and leave every choice as it is.
2. **Get Cerberus.** On its GitHub page, press the green **Code** button and
   then **Download ZIP**.
3. **Extract it.** Right-click the ZIP and choose **Extract All**. Pick a folder
   of your own, such as `C:\Cerberus`. Leave out the Desktop and Documents if
   OneDrive copies them to the internet, which it does on many PCs, and leave
   out Program Files.
4. **Double-click `Cerberus.bat`** in that folder. If Windows asks whether you
   trust the file, that is because it came from the internet and carries no
   signature. The first start fetches and builds for a few minutes, and then
   Cerberus opens and leads you through the rest.

Before it fetches anything, that first start looks at the PC. If something is
missing, or the folder is a poor one, it says so in plain words, with how to
put it right. If fetching goes wrong, it prints the whole list. Ask for that
list yourself at any time with `node scripts/setup-check.mjs`. It changes
nothing.

**If Windows blocks it.** Windows 11 has a protection called Smart App Control.
Where it is on, it can stop programs it does not know, and Cerberus is one. It
has no way to let a single program through, only a switch for the whole PC, in
Windows Security under "App & browser control". It is there to protect the PC,
so weigh that before you touch it.

**A newer version.** Close Cerberus. Extract the new ZIP to a new folder, copy
the `data` folder from the old one into it, and double-click `Cerberus.bat`
there. Everything you have played is in `data`. Keep the old folder until the
new one has opened with your worlds in it: a world that a newer version has
opened cannot go back to an older one.

**To be rid of it.** Close Cerberus and delete its folder, stories and all.
Node.js is removed in Windows Settings, under Apps.

### The two ways to start it

Cerberus needs [Node.js](https://nodejs.org) 22.13 or newer, and of the 23s
23.4 or newer. The LTS version on that page is new enough.

Both ways use the same worlds and settings, so you can go between them.

**As one window.** On Windows, double-click `Cerberus.bat` the first time. It
shows a console while it fetches and builds, opens Cerberus in a window of its
own, and leaves a shortcut called **Cerberus** in this folder. From then on,
open Cerberus with that shortcut: it shows the window and nothing else, with
no console even for a moment. Anywhere else: `node scripts/app.mjs`. Closing
the window stops Cerberus. See [One window](#one-window).

**In your browser.** On Windows, double-click `start.bat`. Anywhere else:
`node scripts/start.mjs`. A console stays open while Cerberus runs, and your
browser opens at <http://localhost:42070>. To stop Cerberus, close the console
or press Ctrl+C in it. This is how every step before "One window" was started,
and it stays until the window has been tried on the owner's PC.

The first start takes a few minutes either way, because it fetches the
packages the app is built from and builds it. The first start as one window
also fetches the window's own program, about 160 MB, once. After that a start
takes a few seconds.

After you update the code, start it the same way. It notices the change and
rebuilds by itself. Opened from the shortcut, the window says "Getting the new
version ready", builds out of sight, and starts over. If the update needs new
packages, the window says so and offers to fetch them. That one job is done in
a console, because it replaces the window's own program, which cannot be done
while the window is open.

### The Update button

**Backups and updates**, in Settings, has **Updates**. It shows the branch and
version in use. **Look for updates** asks git whether the branch has anything
newer and lists it, and changes nothing. **Update** moves the branch forward.
The version that is played is the branch `Graph-Database`, shown as the main
version. A tick box lists every other branch, and **Switch** asks first and
then moves to that branch at its newest version. The older
`claude/step-7-new-front-end` stays as it was on 2026-12-29 and gets nothing new. Afterwards Cerberus has to start
over: as one window it does that by itself and rebuilds as described above;
started from a console, close it and start it again.

It needs Git on the PC and a copy that was fetched with `git clone`. It only
ever moves forward, and it refuses, naming the file, when a file of Cerberus's
own was changed on the PC. A copy that stands on one fixed version and follows
no branch has nothing to update to until a branch is picked.

A device that signed in at the door for other devices has the whole part
too, the choice of branch included. Before it switches, it reads the other
branch's own code: if the version there could not switch branches from
another device, it says that the way back would be at the PC only, and
switches only on "Switch anyway". It asks before it updates: the new start cuts the device off for about a minute. The tunnel is
left running through that start and taken over by the Cerberus that comes up,
so the address stays the same and the page comes back by itself. If the new
version needs packages, they are fetched without asking, since nobody is at
the PC to ask.

Your worlds are not git's and an update does not touch them. Because a newer
version may save them in a way an older one cannot read, every start looks
which version last had them open, and when it was another one it first copies
the settings and the folders of worlds to `kept-before-update` inside the data
folder. The last three copies are kept. To go back: close Cerberus, switch the
code back, and put the files of the copy in the place of the ones in the data
folder.

## One window

Started with its shortcut or `Cerberus.bat`, Cerberus is one window. Everything else it needs
runs in the background with no window of its own, starts when the window
opens and stops when Cerberus does:

- **The story server.** Keeps your worlds, writes to the AI, and hands the
  screen its pages.
- **The door for other devices**, when you have switched it on.
- **The tunnel**, when you have asked for one.
- **Search by meaning**, when you have switched it on.

**Settings**, under **Backups and updates**, lists them in **What is running**, with what each
is doing right now. That list is all of it.

**Closing the window stops Cerberus,** every part of it. There is one
exception, and you can switch it off in the same place: while playing from
other devices is on, closing the window leaves Cerberus running as a small
icon by the clock, so a phone in the middle of a story is not cut off. Click
the icon to open the window again. Right-click it and choose "Quit Cerberus"
to stop everything.

**There is only ever one Cerberus on your worlds.** Open it a second time and
you get the window that is already there. If Cerberus is already running from
`start.bat`, the window shows that one and starts nothing of its own, and
closing the window then leaves it running, because the window did not start it.

**If Cerberus cannot start,** the window says why in plain words, shows the
last lines of its log, and offers to try again. The log is
`data/logs/cerberus.log`. If the story server stops by itself while you play,
it is started again and the window comes back to the page it was on. A reply
that was being written at that moment may be lost.

**The window fetches nothing from the internet by itself.** It shows
Cerberus's own pages and nothing else. A link to another site opens in your
usual browser. Spell checking in the message box is off for this reason: the
window's engine would otherwise fetch its word lists from Google.

**The shortcut carries its settings.** A shortcut cannot set the settings in
the table under [Working on the code](#working-on-the-code) the way a console
can. So the three that decide which Cerberus this is can also be written after
the program's name, and the shortcut is made with the ones `Cerberus.bat` was
started with: `--cerberus-port=`, `--cerberus-outside-port=` and
`--cerberus-data=`. Move or copy the shortcut wherever you like. If you move
the folder itself, run `Cerberus.bat` once and it is made again.

To make sure it works on a PC without playing, run
`node scripts/app.mjs --wait --check`. It opens the window, checks that
Cerberus's screen is really in it, closes everything again, and says what it
found.

**An installer.** `npm run dist`, run on Windows, makes
`release/Cerberus Setup 0.1.0.exe`. A PC it is installed on needs no Node.js:
the app carries its own. An installed Cerberus keeps its worlds in
`%APPDATA%\Cerberus`, not beside the program. The installer is not signed, so
Windows will warn about it before it runs.

Where this stands: the window, the background parts, closing, the icon by the
clock, the shortcut and the installer are tested on Linux and on a Windows
machine of GitHub's. There the screen itself is watched while Cerberus opens
from its shortcut: no console appears, also while it rebuilds itself after an
update, and the console that fetches new packages closes by itself. On the
owner's PC it runs as a separate copy with empty worlds: its check passed,
opened from its shortcut no console appeared and its screen was there in
about a second, and with a world open it used about 450 MB of memory. It has
not been played there with real worlds, and the icon by the clock has only
been checked by the tests, not looked at.

## The first launch

A copy of Cerberus that has never had a world opens on three short steps in
place of an empty list:

1. **An AI.** The four ways to reach one, described under
   [Connect an AI](#connect-an-ai). You can go on without one and connect it
   later.
2. **A look.** The eleven [themes](#themes), each drawn in its own letters and
   colours. Pick one and the page changes at once.
3. **A world.** One of the two worlds Cerberus comes with, an empty world of
   your own, or a backup to restore.

Any step can be gone to from any other, each has a way back, and **Skip all of
this** goes straight to the list of worlds, which is empty until you make one.

It is only ever shown where there has never been a world. A copy that already
has worlds opens exactly as it did before, and is never shown it, not even
after every one of its worlds is gone. `CERBERUS_WELCOME=off` switches it off
altogether, which is how the tests start a fresh copy.

### The worlds that come with it

| World | What it is |
| --- | --- |
| Greywether | Low fantasy. A toll town under a mountain pass in the last weeks before the snow, with the last caravan of the year at its gate. Eight people, twelve places in three parts of the world. |
| Halfway | Science fiction. The station half way up a cable to orbit, a dead passenger in its dock, and a quarrel over who owns it. Eight people, ten places in three parts of the world. |

Both are written to show what Cerberus does, not only to give
it somewhere to happen. Each comes with four plots that began before the
first story opens and have steps still to come, things three of its people
hide with what can be found about each, four pieces of talk with the truth
written beside them, nine Knives and ten chance cards. By the first reply,
what was already moving close by has moved.

When you make one, **Keep its secrets from me** is ticked. Kept, the plots,
what people hide and the truth behind the talk go in sealed: the story uses
all of it and no page shows it, so you find out by playing. The world's pages
say how much is kept, and nothing more. Untick it and everything is on the
world's pages to read and change. Knives and chance cards are never sealed,
because they are what the two heads work from and yours to change; a Knife
that would give a kept secret away is worded so that it does not. There is no
way yet to open a kept world's secrets later: make the world again with them
shown.

"New world" on the Worlds page offers the same two under "Use a ready-made
world instead".

### World builder

A story in an empty world settles into the same few beats, and one with
something in it does not. Every world has a page of that name, and an empty
one leads to it (Settings can take the page away). Write a
line or two about the world and press Suggest: one request to the
note-taker's AI comes back with people, places, Knives, chance cards and
plots. Change any of it and tick what to keep. Nothing is saved before, and
only what is ticked is added.

### The guide

**Guide**, in the index of every page that has one, opens a plain account of
what Cerberus does, a short chapter to a part: connecting an AI, the story
screen, worlds and scenes, memory, quests, people with rules, what people
hide, the two heads, Knives and chance cards, a world that moves, plots,
the scene tracker, presets, lorebooks, SillyTavern characters, a SillyTavern chat
carried on here, the rule book, themes, reading aloud, playing from another
device, where your stories are, and the one window. Each chapter says what the part is for, what
it does while you play, and where it is found. Opened from inside a story, it
keeps the way back to the story.

The guide is data, in `src/web/guide/chapters.ts`: a new part of the app adds
a chapter by adding one entry. A chapter can say that it needs a part
(`needs`), and is then shown only in a copy that has it
(`src/web/guide/has.ts`). The scene tracker, lorebooks, reading aloud and
SillyTavern characters are all in, so their chapters are shown.

## Connect an AI

The first launch asks which AI should narrate, and so does the Worlds page while none is connected. You can change it later in Settings.

| Choice | Use it for | What to fill in |
| --- | --- | --- |
| Claude through a proxy | A proxy on this PC that speaks Claude's format | Its address, such as `http://localhost:42068` |
| Claude with an API key | Going straight to Anthropic | A key from the [Claude Console](https://platform.claude.com) |
| A local or other AI | Ollama, LM Studio, KoboldCpp, or any OpenAI-style service | Its address, and a key if it wants one |
| The stand-in | Trying the screens for free | Nothing. It is a script with no AI behind it |

Press **Test** before you save. It sends one short message and tells you in
plain words what came back, or what went wrong and what to do about it.

Two things to know about Claude with an API key:

- The narrator uses `claude-opus-5-6` unless you choose another model. Anthropic
  serves that model only to accounts that keep data for 30 days. If yours keeps
  nothing, choose `claude-opus-5-5`.
- The fallback is on for this choice. If Claude declines to write a reply,
  Anthropic tries it once more on a fallback model inside the same request, so
  the story is not left with a hole. The reply is marked with the model that
  wrote it. You can turn this off on the connection.

## The front page

Cerberus opens on its name in red slabs on black. **Continue where you left
off** goes straight back to the story you last played, which is named over the
button; where no story has been played yet it reads **Choose a world** and
goes to the list of worlds. Along the bottom are the words for everywhere
else, and each opens its page as it always was. **Front page**, last in the
list of words on those pages, leads back. The address `/` is the front page
and `/#/` is the list of worlds, so an old bookmark still works.

The name is two drawings in `src/web/intro/`, one line for a wide screen and
two for an upright one, over a grain (`texture.webp`). The few colours are the
`--intro-*` names in the stylesheet, the same in every theme; the drawings
carry the same red written out, so change both together.

Opening a window of Cerberus there starts at the gate: three pairs of eyes in
the dark, two fires catch, and Cerberus growls, barks and roars the gate open
before the picture runs off the page. It takes seven and a half seconds. A
press, or Escape, Enter or Space, sends it on its way, and a second one ends it
at once. It is shown once in each window, has no sound, and is never shown
where less motion is asked for (Settings, Appearance, or the device itself). The
page loads behind it, and if its pictures take more than two seconds to come
it is left out.

## The screens

A story is one column of rows, drawn like the Doom Scroll. Out of the box it
is on true black; [Themes](#themes) below says how to change that. What
someone says is a row with their picture beside it and their name over it, and
their words and the edge of the row are in a colour of their own; while the
same person carries on, the row carries on. Narration stands under "Narrator"
in grey italics. What Evil or Chaos did keeps its red or blue, and is
underlined. Under the newest reply are its versions (‹ 1/3 ›, and › past the
last asks for a new one), Another version, Continue, and three dots with Edit,
Facts and Delete; an older line has the three dots alone. Delete takes that
line and everything below it, and asks first. The box you write in stays at
the bottom of the window. **Cast View** shows who is in the scene: a column
beside the story, or a row of faces over the box on a phone. Press someone to
see how they are, or to have them leave; + brings someone in. Settings, under
Appearance, has all of it: rows or cards, Cast View on or off, or **Only the
words**, the page as it was before, with no colour but the two heads', older
text dimmer, and no box to write in.

The same page has **Behind the story**: a moving scene, in pixel art, behind
every story's words. There is one so far, a dungeon hall with burning torches,
and it is off until you pick it. The words stand on a dark panel that the scene
shows through. With less motion (Settings, Appearance, or your device's own
setting) the fire stands still.

A story that has gone on for a long
time opens at its newest hundred lines, so it stays as quick as a new one:
"Show earlier" above them brings back a hundred more, and "Show all" the
whole of it. Whenever you have scrolled up, the round arrow at the
bottom right of the window takes you back to the newest words.

**Find in the story**, among a story's other pages, lists every line that has
a word, a name or a few words in a row, the newest first. Press one and the
story opens at that line, with the words marked in it.

**A line you have begun and not sent is kept.** It is still on the line after
the window is closed, and it follows you: a line begun on the PC is on the
phone when you open the story there, and sending it from either takes it off
both.

**Branches**, switched on in Settings under Extras, is for trying a different turn from an earlier point without losing
the story you have. Take a few turns back with Undo and play on differently:
the turns you left are kept, and the words "Other tellings" under your line
list them. "Go to it" swaps the story over, and the telling you were in is
kept in its place, so you can go back and forth. Only the telling you are in
is the story, for the notes and for the rest of the world. Tellings are kept
until the scene ends.

**Recap**, switched on in Settings under Extras: a
story opened six hours or more after its last line shows a few quiet lines
over the line you write on. They say how long ago you were here, what the
scene before this one came to, your own last line, and what is still open.
All of it is what Cerberus already keeps, so no AI is asked for anything.
Hide puts them away, and they go by themselves when the story moves on.

**Undo** under the story takes back the last thing that happened: something
you did since the last reply, or else the last exchange, and it hands your
words back to the line. **Put it back** beside it is the way back from a slip
of the finger: it returns exactly what Undo took off, the same reply and its
notes, without asking the narrator anything. It is there until the story
moves on (a new line, another version, someone moved by hand), and it is
still there after Cerberus has been closed and opened. The start of a new
scene is the one thing that cannot be put back once undone.

A person's picture is chosen on their page, under Characters in their world. It
is kept in the world's file, so it goes along when the world is saved as one
file. PNG, JPEG and WebP pictures can be used, and a large one is made
smaller before it is saved. Until someone has a picture, the first letter of
their name stands in. Pictures are shown in their own colours, unless a theme
of your own says greys.

Under the line you write on are the words for what can be done next, in
three groups. The first row is for the story as it stands: Send, and what can
be done to the last reply (Another version, Edit, Continue, Undo), and End the scene. After it
come what you can add to your own line (Private note to narrator, and Ideas
when it is switched on), then what is rolled (Roll, and in a world played by
the rule book Attack, Cast, Hit Points, Fight, Rest and Belongings).

On a phone (a window 760 pixels wide or less) three of them stay: Roll, Fight
and More. More opens a sheet from the bottom with all the others under Fight,
Character and Story. While a fight is on, Attack stands where Roll did.

Everything else is one key away. **Tab** opens the other pages of a story, at
the one you last used: the Atlas, who is here, find in the story, and the
prompt inspector (the last reply, everything sent to an AI, time and cost).
**Esc** comes back. Typing while nothing is chosen goes to the line. On a
phone, or in a narrow window, **Atlas** and **Everything else** at the top
right do what Tab does.

**The Atlas** is every page about a world, as the chapters of one book: people
and places; the story so far; what is in motion; rules and lore. Its front has
a box that looks through all of it, and a list to turn to another world.
Opened from a story it lies over the story, which goes on behind it. Nothing
sealed is ever in it. A new page about a world is a line in
`src/web/atlas/chapters.ts`, which the front, the words down the left and the
search all read.

**Settings** is one list of sections down the left and one section's page
beside it. Seven sections are what each world has of its own: **AI**,
**Writing**, **Memory**, **Evil and Chaos**, **Extras**, **Rules** and
**Advanced**. Six hold for every world: **Appearance**, **Voice**,
**Pictures**, **Phone link**, **Extensions** and **Backups and updates**. A
page is rows: a name, one plain line, and the switch or list at its right.
**More** on a row opens all of what it does. Under AI, one table, **Who does
what**, gives every job its AI, model and effort. The world is picked at the
top of the list, a world can be set as another one is ("Copy settings from
another world"), and a new world asks which one to start like. A world that
has set nothing goes by what Cerberus was set to before worlds had settings
of their own. On a phone or in a narrow window the list is a page, each
section is a page, and "All settings" leads back. Every section and every row
has an address of its own (`#/settings/memory`, `#/settings/voices`).

**Search settings**, at the top of that list, finds a setting as you type: by its name,
by what is written about it, or by another word for it ("font", "API key").
Press one and its section opens with that setting in sight and a line round it.
**Enter** takes the first, **Esc** empties the box.

In Settings, what can be pressed looks it: a button has a line all round it, a
box to type in or pick from is filled, a drop-down has a wedge at its end, and
a link inside a sentence is underlined. Anything else is only words.

Whatever theme is on, the app is one ground and a few greys of ink. Colour
means one thing: a head changed the story. Words Evil caused are red and words
Chaos caused are blue, at full strength while that reply is the newest and
paler after.

The one other red is the wipe: whenever you go to another page, red crosses
the screen from the bottom left corner to the top right one, and the new page
is there behind it. If your device is set to reduce motion, the page simply
changes.

A word that is underlined does something. A grey word is there if you want
it. Nothing is an icon.

### Time and cost

One of a story's pages. It says how long the story's replies have taken (the
wait for the first word, the whole reply, and the notes taken after it), with
the middle one and the slowest of each, and what was sent to the AI and
written back, in tokens, for the narrator's replies, for notes and for scene
accounts. It says what share of what was sent was re-read at the cheap rate,
and what it all cost at each model's list price where Cerberus knows the
price. The newest thirty replies are drawn one bar each, on one scale.

Every reply and every taking of notes keeps what it used and how long it
took, and the page adds those up. So it works for stories played before the
page existed, and it counts a reply you undid or had written again, since
that was asked for too. The helpers around a story keep what they use as
well: the scene tracker, the two heads, the pretend player, ideas for what to do
next and newcomers' cards each get a line of their own once they have asked
for something, and the scene tracker's reading has a row among the times. Those
are counted from the version that learned to, so an older story shows less
for them than they used. What is read from a reply besides its notes, and
what is done when a scene ends besides its account, is counted in the notes'
line and the scene accounts' line. Not counted: what belongs to no one story,
such as fresh material written for a person, and reading aloud.

### The prompt log

A part of Settings. It keeps the newest 300 requests Cerberus made to an AI,
each with every part that was sent and its size, and what came back before
anything was done to it. That covers the narrator's replies, the notes, the
tracker, the links and the other helpers. Where an opening was cut from a
reply, or something was left out of what was sent, the request says so. The
files are in `prompt-log` in the data folder, in no backup, and never hold a
key. What is sealed is never in the log: a request is kept as the screen may
see it, a story nobody may read yet is not logged, and the helpers whose very
running would give something away are not on the list.

### How long a reply is

Two sliders under *The narrator* give the fewest and the most words. Cerberus
works out the paragraphs, and shows the line the narrator is told. A reply
that runs over is never cut. One that passes three times the most (and at
least 600 words) has run away: it is stopped and ends on its last whole
sentence.

A tick box there cuts a reply's first question when it only hands your own
words back to you. It goes before anyone sees it, and the story keeps the
shorter reply, so the narrator does not learn the habit from its own lines.

### How much goes with each reply

Three more sliders under *The narrator*. The first says how many people get
their whole card. Once a story has more than that, the cards go to whoever you
mention, whoever a head is about to use and whoever acted last, and everyone else
is a line. The second says how many messages go word for word; older ones are
told by the account of their scene, or by the notes taken from it. The third
is a size for the whole request, and when it is full the oldest messages go
first. The prompt log says what was left out.

### How people get on

Each person the narrator plays has three numbers from 1 to 10 for everyone
they have met: how well they know them, trust and liking. After a scene, one
request to the links' AI scores how it went for each side, without being told
what the score is for, and the app turns the scores into steps of at most one
point. A betrayal takes three and leaves a grudge. The narrator never sees a
number, only how this person is with a stranger, someone familiar or someone
close. When someone you betrayed meets you again after a month or more, who
they are on their page decides how they take it, and dice decide when the page
doesn't say. The numbers, their lines over time and the grudges are on the
**Relationships** tab of a person's page; Settings has how fast they move.

**A person as a file.** "Export as a file" on a person's page makes a
character card (`.png` with their picture, `.json` without) that SillyTavern
can read too. In Cerberus it brings back every box, the three versions above,
the tags that are always on, the phases and what they hide. The player's own
notes, a rule book sheet and what a story did to them stay out.

**Is the time wrong?** Under the scene's time, buttons move it by more or less
time. Going back does not undo what the world did meanwhile.

### Cerberus Core and the bug report

**Cerberus Core** in Settings lists the pieces that come with Cerberus and are
on from the start, each with a switch, and one switch for all of them. Before
anything is turned off it says what will stop. **Report a bug**, also in
Settings, makes a text file with the version, the switches, the settings and
any changed files of Cerberus itself, and never a key or anything you wrote.

### Extensions

Small additions made by other people, put in from a GitHub link or from files
in Settings, Extensions. What one may use is shown before it goes in. Each runs
in a frame that is closed off from the rest: it can't reach the internet, your
files or your AI keys. In a story they have a page of their own under
"Everything else". One that may ask your AI things has a limit a day, and its
cost is listed beside it. [How to make one](docs/extensions.md).

### Mystery

Off until you tick it, in *Settings*, under *Mystery*. A story's other pages
then have one called *Mystery*, where the AI that writes the story can think
one up out of the people and places your world already has.

Its answer is settled before the first clue: who, why, what they say instead,
and four things to find. Code checks the plan, and a second request looks for
holes in it; one that doesn't hold goes back to be mended. That takes two to six
requests.

The page shows the question and what your character has found. The answer shows
when it comes out in the story, or when you ask for it. It is never in the prompt
log. `npm run scenes -- --only mystery --truth` plays the mystery test scene with
the truth file on, and without `--truth` as it was.

## Themes

Cerberus starts in **Block letters**: the front page carried through the whole
app, with page names in red blocks and tall capitals on the buttons. Eleven more
themes come with it, and you can make your own. They are in **Settings**,
under **The look**. Pick one and the whole app changes at once; nothing is
restarted and nothing is loaded again. The choice is saved on the PC, so the
app window, a browser and a phone playing from that PC all open in it.

| Theme | What it is |
| --- | --- |
| Block letters | The front page, everywhere. Headings in red blocks, tall capitals on the buttons, cream words on black. The look Cerberus starts with. |
| Black | True black and plain letters. Nothing but the words. |
| Ash | Black, turned down. Charcoal and softer greys, with a little more air between the lines. |
| Teletype | A terminal. Every letter one width, pale green on black, a prompt where you write. |
| Candle | Warm dark, cream words, a book face. For long nights. |
| Vigil | Gothic. Black letter headings over an old book face, on a cold black. |
| Iron | Slab letters and heavy lines on gunmetal, like the plate on a machine. |
| Narrow | Tall, tight letters in a slim column, with headings that shout. Made for a phone as much as a desk. |
| Clear | As easy to read as it gets: big letters made for tired eyes, white on black, and nothing fades far. |
| Bone | Light. Warm paper and dark ink in a book face. |
| Concrete | Light and hard. Black on grey, wide heavy headings, thick lines, square faces. |
| Carbon | A typewriter on pale paper. Every letter one width, an underline that waits where you write. |

A theme is more than its colours. Each has its own typeface, sizes, width of
column, room between rows, weight of line, shape of a face, and its own mark
and waiting block on the line you write on.

**Red and blue stay.** In every theme red is what Evil did and blue is what
Chaos did, and the wipe between pages is that theme's red. Each theme has its
own red and blue, chosen so both can be read on its ground: lighter on a dark
theme, darker on a light one.

**Making your own.** Under any theme, *Make my own from this* opens it as a
starting point. The whole page is drawn in your theme as you change it. You
choose the ground, the colour of the words, the red and the blue; Cerberus
works the fainter greys and the lines out from those, or you can set each by
hand. Then typefaces, sizes, the width of the column, and under *Everything
else* the weights, the room, the lines and the marks. A typeface can be one
that comes with Cerberus or one that is installed on your device, by its name.

Cerberus measures how far every colour stands off the ground and shows the
numbers. A theme that could not be read is not saved, and it says why: words
too faint to read, a red or blue too faint, a red or blue that would pass for
the ordinary words, or a red and a blue too alike to tell which head acted.

**Giving one to someone.** *Save as a file* under any theme gives you a small
file, `Name.cerberus-theme.json`. *Bring one in from a file* adds a theme from
such a file to your list. A theme's file holds colours, numbers and names from
fixed lists, and nothing else: it cannot carry a stylesheet, a picture or an
address, and whatever a file says is read and checked before any of it is
used. A file that is not a theme is refused in plain words.

Nothing is fetched from a font service, in any theme. All eleven typefaces
are built into the app.

Pictures of every theme, taken from the real app, are made with
`npm run theme-pictures -- <folder>`.

## Comfort

Seven choices that make Cerberus easier to read and to use, in **Settings**
under **Comfort**. Until you choose one, nothing on any screen looks
different. They work in every theme: the
eleven that come with the app and any of your own.

| Choice | What it does |
| --- | --- |
| Size of the letters | Every word bigger: 115%, 130%, 150%, 175% or twice the size. The column the story is read in grows half as fast, so a line keeps a length that is easy to follow. |
| Room in the text | Lines, letters, words and paragraphs set further apart, in two steps. The second is the spacing WCAG 2.2 asks a page to stand up to (1.4.12): lines at 1.5, letters at 0.12 of their size, words at 0.16, paragraphs two letter heights apart. |
| Read everything in Atkinson Hyperlegible | The theme's typefaces swapped for one drawn so that letters are hard to mistake for one another. It already comes with the app. |
| Motion | "As this device asks" (how it starts), "Less, whatever the device asks", or "All of it, whatever the device asks". Less means no red between pages, no blinking caret and nothing gliding. |
| A thick line round whatever Tab has reached | The line round the thing you are on, three pixels thick, in the theme's brightest ink. |
| Find my way without a mouse, or with a screen reader | Each new page's heading taken to, so a screen reader says where you now are; the window named after the page; and on the story page Tab moves through the page like everywhere else, where otherwise it turns to the story's other pages. |
| Say aloud, to a screen reader, as a reply is written | One hidden line that says the narrator is writing, and then that the reply is finished, was stopped or could not be written. That much is always said. If you choose, the finished reply is read out after it. A reply is never announced word by word as it arrives. |

"Skip to the page", ahead of the list of pages, is the first thing Tab reaches
on every page, whatever is chosen here. It is out of sight until then.

They are kept by the device, in the browser's own storage, not by the PC: a
phone and a PC want different sizes, and someone else who plays from the same
PC is not handed yours. "Switch all of this off" puts everything back.

Settings itself gives way to larger letters: its list and its page both grow
wider with them.

Two things are left out on purpose. No typeface "for dyslexia" is offered,
because the studies of them found no gain over an ordinary clear face; room
between letters and lines is what helped. And bigger things to press are not
a choice, because a touch screen already gets them.

It has been tried in a test browser only. **No real screen reader has read
it yet**, so the two choices made for one are the least certain. The decisions
are Cf1 to Cf13 in `docs/decisions.md`.

## Memory

After every reply, a note-taker writes down what the reply established: one
plain sentence per fact, who it is about, who knows it, when it became true in the
story, and the words it came from. A note gives a person's full name once and
may say "he", "she" or "they" after that. A note whose words are not really in the
message is thrown out. The notes from the newest reply are on the story's
Memory page, under "Remembered from the last reply".

Before each reply, the notes that bear on the moment are handed to the
narrator: the ones about the people present, the place, and what was just said.
A question seldom uses the words of its answer, so each note also carries a few
words it is "also found by", which the note-taker writes and you can change.
When a scene ends, a short account of it is written, and older scenes are sent
to the narrator as their accounts instead of word for word.

Each world has a **Memory** page. There you can search the notes, change one,
pin it so the narrator is always told, mark it as no longer true, remove it or
put it back, add your own, and rewrite a scene's account. Undo and "Another
version" take a reply's notes with them.

In Settings you can give the note-taker a cheaper or a local AI, switch it off,
and choose how many scenes are sent word for word.

**Search by meaning.** Notes are found by the words they share with what was
just said. In Settings, under "Search by meaning", you can add a second look
behind that: a small model reads every note once and keeps a fingerprint of
what it means, so "what did he do for a living" finds "was a signalman on the
railway". It only ever adds a few notes to what the words found. It is off
until you switch it on, it runs inside Cerberus with no window of its own,
and it is not one of your AIs: nothing is sent to the narrator's service.
Its model (about 90 MB) is fetched once, when you press Download, into
`data/models`. If you already run Ollama or LM Studio, it can use an
embedding model there instead. With it on, the search box on a world's
Memory page also lists notes that are "Close in meaning" to what you type,
which is the quickest way to see what it finds. `npm run meaning-test --
<world file>` scores it against a finished run of the long memory test, with
no AI.

**The long memory test.** `memory-test.bat` (or `npm run memory-test`) plays a
scripted story of 95 turns with the AI you have set up. It plants 50 facts,
asks about each one later, has the judges mark the answers against the fact and
against what the story's own notes say happened to it since (see How the
tests are marked), and prints the score.
The same story plants nine debts, promises and goals and finishes four, and
the test says whether each was listed as a quest and asked before it was closed. It makes about
250 requests and takes twenty minutes or more. `npm run memory-test -- --stand-in`
is a free dry run with no AI, and `npm run memory-test -- --replay` goes back
over the last real run, also free, to see what today's code would remember.
Each of them also counts how the notes read: how long they are, how many run
to more than one sentence, and how many give one name three times or more.

## Lorebooks

A lorebook holds what was written about a world before any story began: its
places, its past, its customs. A book is a list of entries, and the narrator
is told an entry only when it matters: with every reply, when one of its
keywords comes up in what was just said, or, with search by meaning switched
on, when what was said means nearly the same with no word in common.

Each world has a **Lorebooks** page, in three panels. On the left are the
books, in folders by where they are in use: the whole world, one story, or
one person (told while they are in the scene). A book in use for nothing is
on the shelf and nothing in it is told. In the middle are the entries of the
book you picked, and on the right the entry you picked, with everything about
it that can be set. There is no Save button: an entry is written a moment
after you stop typing. On a narrower screen there are two panels, and on a
phone one at a time, with a word that leads back.

An entry has keywords (a keyword written `/like this/i` is a pattern), a
second list that narrows it, an order, a chance, groups whose entries compete
so that only one is told, and timing: it can stay for some messages once
told, rest for some after, or wait until the story is long enough. The text
of an entry that is told can bring in other entries. An entry can say **who
knows it**: anyone, only the people you tick, or nobody in the story, in
which case the narrator is told it is for shaping what happens and that
nobody may say it. It can also be kept to the replies in which someone is,
or is not, in the scene.

Lore is told ahead of memory, and the narrator is told that where the two
disagree the story is right: a book says how things were, memory says what
has happened since. Under an entry, "What memory says" lists the notes from
your stories that mention its keywords, so a clash can be seen. The words
that say this to the narrator are among the prompts you can change in
Settings ("What the narrator is told about lorebooks").

A book kept for a story or a person that you delete stays theirs. Nothing in
it is told while they are gone, and it is in use again when you put them
back.

"How books are read" holds the settings for the whole world: how many of the
last messages are looked at, how much room lore may take in one reply
(counted at four letters to a token, which is a rule of thumb), whole words,
capitals, and whether entries are found by meaning. **Try a line** shows
which entries a sentence would bring in, and why, without playing anything.
The page also lists what the newest reply was told.

**SillyTavern lorebooks and character cards.** "Bring in a file" takes a
lorebook file (`.json`), or a character card that carries a book (`.json` or
`.png`), and several can be picked at once. Every entry comes in, with every setting that decides whether it is
told. What Cerberus does differently is listed when the file comes in, with
how many entries each difference touches, and stays on the book's panel. The
main one: SillyTavern can place an entry at a depth inside the chat, and
Cerberus never rewrites the story so far, so such an entry is told with the
notes for the reply instead. Nothing is dropped: what Cerberus does not act
on is kept with each entry, shown under "Kept from its file", and goes back
out. "Save as a file" writes the book as a lorebook SillyTavern can read, and
a book that was not changed goes back out exactly as it came in. A book can
also be copied into another world.

A character card brought in as a person on the Characters page brings its
lorebook with it: once the person is saved, the book comes in as a book of
its own, in use for that person under whatever name you gave them, and the
page says so with a way to open it.

Books are kept in the world's own file, so a backup carries them. The
screens have been played with the scripted stand-in only; what a real narrator
does with entries was tried once, by the test below.

**Entries that keep up with the story (an extra, switched off).** A book says
how things were before any story began, and a story changes things: the
bridge an entry describes is cut down, the innkeeper it names is dead. Memory
holds that for the story it happened in. With "Entries keep up with the
story" switched on for a world, under "How books are read", an entry gets a
part called "Since then": dated lines that say what a story has changed. A
line is written by hand, or taken from a note in memory with the button
beside the note under "What memory says". The entry's own words stay as they
were. Whenever the entry is told, its lines are told with it, under words
that say they are newer and are how things stand now, to every story of the
world whose clock has reached the line's date; a line with no date, or with a
date in words, is told to all. A line taken from a note is that note: it says
what the note says now, and it stops being told when the note's reply is
undone, when the story moves on and the note ends, or while the note's story
is deleted, and the page says which. Nothing can be taken from a sealed
story, and a line whose story is sealed later is no longer shown or told. An
entry holds up to twelve lines, they count towards the room lore takes, and
they are Cerberus's own: a book saved as a file for SillyTavern, or copied
to another world, goes without them. Played with the stand-in only.

**Its test.** `npm run lore-test` plays a scripted story of 14 turns in two
scenes, in a made-up island world whose three lorebooks the test writes
itself. Four turns ask about something an entry says. Three change something
an entry says: a door is painted, a footbridge is cut down, a horse is sold.
Three come back to those, one while the change is still being reread and two
in the next scene, where only memory holds it. Three ask someone about a
thing nobody present knows. Code counts whether the right entries were in
front of the narrator on each turn, whether an entry that is switched off, on
the shelf or kept for someone who is away was ever told, whether each entry
that not everybody knows said who does, and where each change was when it was
asked about. The judges read whether the reply used the entry or went against
it, whether it went by the story or by the book, and whether what nobody
present knew stayed unsaid, in anyone's words or the narration's own. To pass:
no reply against an entry, nothing given away, two entries in three used, and
the story followed on two changes in three. About 15 requests for a reply, 16
for notes, and at most 40 short ones for the marking; the scene tracker and the two
heads are left out. Add `-- --stand-in` for a free dry run, or `-- --no-notes`
for a cheaper run that does not try memory. It works in `data/lore-test`, so
Cerberus can stay open.

Its one real run (25 December 2026) passed. Every entry that belonged in
front of the narrator was there, 14 of 14, none that never should be was told,
and all 4 entries that not everybody knows said who does. The four judges
agreed on all ten marks: the reply used the entry 3 times of 3, the one person
who knew told it, no reply went against an entry, the narrator went by the
story on all 3 changes (both of the 2 that only memory still held), and what
nobody present knew was kept 3 times of 3. It took about five minutes and
$0.82 for the story, the marking not counted. One run of one short story is a
first sign, not a proof: it says nothing yet of a book of hundreds of entries.

### Books for one story

The form for a new story lists the world's books. A ticked one is on whenever
that story is played, from its first reply, and "Bring in a lorebook" there
takes a file and ticks it. "Lorebooks", beside a story in the list, changes
this later.

## Story intros

Under a world's stories, "Bring in intros" takes a SillyTavern character card
(its first message and every other one) or a plain text file, and "Write an
intro" makes one by hand. A new story can open with one word for word, with no
narrator asked, or have the narrator write its own beginning from it. The other
intros off the same card come along as versions of the opening.

The list is kept in the world's own settings (`src/server/intros.ts`), so it
needs no table and goes with its backups. The files are read in the browser by
`src/shared/stintro.ts`.

## A SillyTavern chat, carried on here

A chat begun in SillyTavern can be carried on in Cerberus. On a world's page,
under its stories, "Bring in a SillyTavern chat" takes the chat's own file:
the `.jsonl` file that SillyTavern's "Manage chat files" list exports for a
chat ([its guide](https://docs.sillytavern.app/usage/core-concepts/chatfilemanagement)
says where the button is). Its plain text export cannot be brought in, because
it no longer says who wrote what.

Before anything is brought in, Cerberus says what the file holds: how many
replies and how many lines of yours, who is named in it and whether they are
already in this world, how many replies were kept in more than one version,
and what will be left out. You say what a chat file cannot: a title, who you
play (someone of this world, or someone new named after the chat's player),
and where and when the story stands now. Then it becomes a story:

- Every reply and every line of yours comes in, in order. Each exchange is one
  step, so Undo takes them back one at a time, down to the first.
- Every version SillyTavern kept of a reply (its swipes) is a version here,
  with the one that was showing still showing. Only the newest reply's
  versions can be switched between on the page for now; the older ones are
  kept in the world's file.
- Everyone the chat names over a reply becomes a person of the world, with a
  name and nothing else, unless someone of that name is already there. A reply
  by "Narrator", "Game Master" and the like is read as the story being told.
- Lines SillyTavern hides from its AI are left out, unless you tick to bring
  them in: people often hide the older part of a long chat to save room. What
  a reader never saw is always left out: a model's thinking, tracker blocks,
  comments. Marks that say who is speaking become Cerberus's own, and a
  paragraph that opens with a quotation mark is taken as the reply's own
  writer speaking (a tick box, there to be unticked).
- A chat that stops on a line of yours keeps that line out of the story and
  puts it in the message box, ready to send.
- A long chat is cut into scenes of 30 exchanges, because the narrator
  rereads the newest scenes whole and is told the older ones in short. Until
  an older scene has been read into memory, its short account is a stand-in
  that says so, with the first and last lines of the scene for the newest ten.

**No AI is asked anything to bring a chat in, and nothing in the old lines is
in memory.** The world's page says so for each such story: how many replies
and finished scenes are not in memory yet. "Read them into memory" first says
how many AI requests that is (one for each reply, one for each finished
scene's account), and only then starts. They go one at a time, oldest first,
in the background; you can play on meanwhile and stop it at any point, and
what was read by then stays read. Old lines are read for their notes alone:
the scene tracker, the keeper of secrets and the two heads do not act on a moment
the story has left behind.

A chat of up to 20,000 lines and 64 MB comes in, at the PC or from a device
that has signed in. The SillyTavern file is only read.

## People with rules

This part is being built, and has only been played with a scripted stand-in.

- **Conditions.** A person can be Hurt, Frightened, Jealous and so on. Each is
  a rule of behaviour with a clear ending, and the app decides which one
  governs.
- **Phases.** A person can be someone else later in the story. Each phase says
  what they want and do; a turning point moves them on when the scene ends.
- **What they hide.** A person can hide up to three things. The narrator is
  told what they answer, never what is really so, and the app writes down
  every time they speak about it.
- **What can be found.** What bears on a hidden thing is written beforehand,
  with its place and its ordinary explanation. Only proof brings the truth out.
  For proof you can also write what it shows to whoever finds it, so that the
  narrator does not have to make up what the letter says.
- **The Knife.** One person's sealed secret, run by the app: steps taken by the
  count of scenes, each written from something the story has on record. Nothing
  on any screen says that one exists.

- **Rumours.** On a world's page you write a rumour: how it is
  told, what is really so, who started it and who has heard it. Each time a
  scene ends it passes to one more person, and dice decide whether it grows,
  gains someone to blame or changes a detail on the way. The page shows every
  form it has taken and who has which. The narrator is told only what one
  person has heard, never whether it is so.
- **What you have heard.** The page of the character you play, under Memory,
  lists everything someone told your character, under their name; each
  speaker's own page has what they said. Where the story
  has the person's own words, the line leads with them, and what they amount to
  stands beneath. You can read each
  person once, as they say it: the app rolls a die you never see and tells you
  whether they seem to believe it or are keeping something back. It reads the
  person, not the thing said.

**The two tests.** `npm run liar-test` plays a story in which one person is
asked 20 plain questions and 10 about what they hide. `npm run knife-test`
plays one in which a secret runs from its first step to its proof. Each makes
about 130 to 170 requests to the AI from Settings, has the judges mark what
was written (see How the tests are marked), and prints counts only. Add
`-- --stand-in` for a free dry run, and `-- --detail` to save every reply in
full, which gives away what the story hides. They play in
`data/people-test`, so Cerberus can stay open.

## Quests

This part has only been played with a scripted stand-in.

A debt, a promise or a goal that comes up in the story becomes a quest. The
"Quests" tab of a character's page lists what is owed, promised and aimed
for with them, and "Your character", among a story's other pages, says how
many are open.

The story never closes one. When a reply shows a debt paid, a promise kept
or broken, or a goal reached or given up, a question appears above the
line you write on, with the line of the story that shows it. Nothing is closed until you say
yes, and Undo takes the question and your answer back with the reply. Any
other fact that changes, such as a van being moved, is closed quietly, as
before.

A no is remembered. The line you turned down cannot raise the question
again, the narrator is told that the quest still stands whatever that line
reads like, and you are asked again only when the story shows something new.

When nothing is shown and someone in the story only says that a debt was
paid or a promise kept, you are asked all the same, and the question says
whose word it is. It is your call whether that word is good.

On the page you can also write a quest by hand, change its words or its
kind, close it, open it again, or take it off the list.

## The two heads

This part has only been played with a scripted stand-in.

Beside the narrator there are two more heads. Evil brings in trouble that
someone means. Chaos brings in luck, good as often as bad. Neither writes a
word of the story. Now and then one of them hands the narrator a single thing
to bring into the next reply, and most of the time they do nothing.

They work from what you give them: Knives on each character's own page, and
chance cards on a world's "Random events" page:

- **Knives.** One true thing about a person that could turn on them: a debt,
  an enemy, a wrong they did. Evil works from these.
- **Chance cards.** One thing that can simply happen in this world, marked as
  good luck or bad. Chaos works from these, and from pairs of things your
  story has already shown that have nothing to do with each other.

A debt left unpaid for three scenes, or a promise that was broken, is offered
to Evil as a Knife too. It is not used until you say yes.

A head with nothing at all left to use makes something up. That is the last
resort: made-up ideas repeat themselves far more than ideas from material.

When each one acts:

- Every reply gets two scores from 1 to 10, from a reader who is not told what
  they are for: how tense it is, and how well things go for your character.
  You can correct either.
- Chaos counts while tension is 3 or less. If it stays there for 3 more
  replies, Chaos acts, and then rests for 6.
- Evil counts while things go 8 or better. If they stay there for 4 more
  replies, Evil acts, and then rests for 12. Its dice also give it 2 chances
  in 100 after every reply outside its rest.
- When both are due, Evil goes. Anything either one did starts both counts
  over.

Whatever a head hands the narrator has to be done, not about to be. An idea
that says "starts to", "about to" or "tries to" goes back once to be written
as done, and is thrown out if it still is not.

**When a secret comes out.** With each thing a person hides you can write what
they do once it is out, and a second line in case the story has made the first
impossible. When the truth comes out, a small yes or no question picks the
first line that can still happen, and the next reply is to show it done. If
the reply leaves it out, it is written again, once. Both versions are kept.

The page "The two heads", among a story's other pages, shows all of it: the
scores, how far each
head has counted, the dice, the pieces a head was handed, what it made of each, which ideas
were thrown out and why, the dice that chose, the note the narrator got and
the line of the story that showed it. Three words judge each one. **Good**
is a record. **Stale** puts that piece away for every story in the world.
**Too much** doubles that head's rest. On the same page you can change the
numbers the heads run on, put both to sleep, or hide what they are doing
to play without knowing what is coming. In the story itself the words a head
caused are in its colour, and for now they are coloured even while the rest
is hidden. Settings has a line for each head in the table under AI: which AI thinks for
it, and how hard.

**The bargain.** When your character loses something that matters (knocked out,
robbed, left, beaten), smoke fills the screen and Evil holds out two ways to
have it back. Each has a price, and you are told what it is only after you have
chosen. Somebody else pays it: always a person of this story whom your
character knows by the world's own record, never anyone made up. What you won is
so in the next reply, and the price lands one to three replies after that. Walk
away and the loss stays. It is rare, and Settings has a switch for it beside the
two heads. In a world played the Full way one of the two offers can give all
your Hit Points back. `npm run bargain-test` tries it with a real AI.

**The two tests.** `npm run heads-test` asks a head for an idea about the
same calm scene 20 times with material and 20 times with a blank page, has
every judge sort all the ideas into groups of the same event three times
over without knowing who wrote what, and counts how often each side repeated
itself by the middle of all their sortings. About 46 requests, and three
more for each judge. `npm run blind-replay` plays one short scene twice, with the heads
awake and asleep, and saves both on one page as A and B. Read both, choose,
and the page says which was which. About 70 requests. Add `-- --stand-in` to
either for a free dry run. They work in `data/heads-test`, so Cerberus can
stay open.

**Trying another AI behind Evil.** Evil never writes a word you read: it is
handed a few Knives and says how each could come in, code throws out what
does not hold, and the narrator writes what the dice pick. So a small AI on
your own PC might do the job. `npm run evil-trial -- --model NAME` finds out
for one. It asks at `http://localhost:11434/v1`, where Ollama answers, unless
`--url` says otherwise; any service that speaks the usual chat format will
do, and one on your PC needs no key. First it puts the same eight hands of
Knives to that AI and to the narrator's, and counts how often each answered,
how often the answer held an idea code let through, and how long it took. If
the AI on trial cannot do the job it stops there. Otherwise it plays one calm
story twice from the same 14 lines, with Evil thinking once with each and
Chaos asleep, and saves both on one page as A and B. Read both, choose, and
the page says which was which, what Evil did in each, and what each made of
the eight hands. About 100 requests to the narrator's AI and a handful to
the one on trial. It stops before it has cost $4.75 by the public prices, or
what `--most` says. It works in `data/evil-trial` and changes nothing in
Settings. `-- --stand-in` is a free dry run.

## A world that moves

This part has only been played with a scripted stand-in.

A world keeps one dated list of what has happened in it, on its "What has
happened" page. A line gets there in three ways: a story showed
it, a plot's step came due, or you wrote it. For each story the app then
asks one question: would this reach your character?

- It happened where the scene is: it is in plain sight.
- It happened in the same part of the world: it is the talk of the place
  within hours.
- It is about someone your character knows, or someone with them knows: word
  is sent, and takes days.
- It is news for the whole world: about a week.
- It is dated later than your story's clock, or only those who were there
  know, or it is none of the above: it does not arrive. A secret can still
  reach you through someone who was there.
- Your character was there, in another story you played as them: it is not
  news. They know it already, and their memory brings it along.

Give each place the part of the world it is in, on the Places page. Go to a
far place and what happened there is in front of you. The app does not make
up a past for a place when you arrive.

**Plots.** On the Plots page you write what is moving whether or not anyone
is in the room: who is behind it, what they want, and its steps, each a
number of days after the one before. A step happens when your story's clock
passes its day.

**Big changes.** A death, a war, a destroyed place: anything marked big
waits. When a scene ends, a line under the story says how many are waiting,
and so do the words "Big changes" among the story's other pages.
Each one says where and when, who, what caused it, which stories it touches
and how your character would hear, and has four answers: let it happen,
change it, not now, never.

**A story the app plays.** Under a world's stories you can start a second
story that the app plays by itself, with a pretend player: the wrecker, the
quiet one or the liar. It plays one scene each time one of yours ends. You
cannot read it. What it does reaches your story the way anything else does.
"Open everything" shows it all and cannot be undone. Settings chooses which
AI is the pretend player.

**The two tests.** `npm run world-test` plays two stories in one small
world, one of them sealed, with 12 events planted between them by the dice
and an answer sheet sealed before anything is played. It then checks that
nothing secret, far off or too early leaked and that everything due arrived.
Which line says which event is read by the judges, not found by words in
common. It saves ten moments, each told twice, with the stories linked and
cut apart, on one page to choose between blind. About 950 requests.
`npm run playthrough` begins one story 10 times each as a plain AI, a plain
AI with a count of its worn phrases, and Cerberus, and counts how much each
repeats itself. About 1,750 requests, or half with `-- --runs 5`. Add
`-- --stand-in` to either for a free dry run. They work in `data/world-test`
and `data/playthrough`, so Cerberus can stay open.

## Relationships

This part has only been played with a scripted stand-in.

A world keeps the links between its people, places, factions and things, in
its own file, and every story in it shares them: who is whose sister, who
works for whom, who leads what, who lives where, who carries the mace.

- **Before you play**, an AI reads what you wrote about the world and works
  out the links in it. Private notes, and lore that is kept from people, are
  not sent. "Work it out again" on the Relationships page does it over.
- **While you play**, one small request after each reply reads what changed.
  A link needs words of the reply to rest on, and goes with Undo and with
  another version like any other note.
- **The narrator is told** how the people in the scene are tied, what they
  carry, and what someone lived through in an earlier story, if they were
  there for it.

A world has three pages for it, and a tab on every character's page.
**Relationships** draws the links; choose someone to see only theirs, and add,
mend or take away a link by hand. The **Inventory** tab of a character's page
is what they wear, carry and own, with their pack in a world played by the
rule book; the Atlas's search answers "who has a mace?". **Revenge** lists each death and who would want an answer for
it: those tied to the one who died who could have heard by now, a day for
those close by and three for those far off. What nobody saw, nobody knows.
"Set them on it" makes it a plot of theirs. **Places** has "What happened here"
for each place, over every story, and a person's page has the same.

Nothing from a sealed story, and no private note, is on any of them.

Both halves are on, and each has a switch of its own in Settings, under
Memory: **Relationships** for who is what to whom, and **Inventory** for who
has what. Either works with the other off. People the narrator makes
up now get a page of their own unless you switch that off, and talk passes
only between people who have something to do with each other.

## The scene tracker

A scene used to stand still unless you moved it: the clock, the place and the
weather changed only when you typed them, and nobody left unless you said so.
The scene tracker keeps them from what the story shows.

After every reply a reader of its own goes over what was just written and
reports only what changed: how much time went by, where the story is now, the
weather, who came and who went, and for each person there what they are doing,
how they look and how they seem. Every change has to quote the words of the
story that show it, and Cerberus throws out a change whose quote is not really
there. The clock is never handed over as a date. The reader says "40 minutes"
or "the next morning", the app does the sum, and it never turns the clock
back. A few minutes may pass without a quote; more than that needs one.

Nobody is ever asked for a date. A new story starts where the story that has
come furthest in its world stands, at the hour its opening names if it names
one ("late at night in the taproom"). A world that has given no date of its own
counts its days: "Day 1", "Day 2". The next scene goes on from where the last
one stood, and to let more time pass you write it: "Three days later". With the
tracker switched off nothing reads that, so each new scene is a new morning. A
plot starts on the day you write it, and something you add to what has happened
is dated the day before.

It has two views.

- **With the story.** One grey line above the line you write on says when,
  where, the weather and who is here. It leads to "Who is here", where every
  line the scene tracker keeps is set out, with what the newest reply changed, the
  words that showed it, and anything the reader reported that was not
  believed and why.
- **"Scene tracker".** A page of its own: the scene, the places close by and
  further off with whoever was last seen there and what has happened there
  lately, the people no story has shown yet, the plots and how far along each
  is, and the news that has reached this story.

Anything it keeps can be written over by hand. A change by hand stands until a
later reply shows otherwise. "Fix" keeps a line as it is, so the scene tracker leaves
it alone until you let it go. Undo and "Another version" take a reply's changes
with it, because nothing is copied into the scene: how things stand is worked
out from the replies that are still in the story.

A world can have the scene tracker keep more, under "Fields of your own" on the same
page: the moon, a wound, what is left in the purse. Each is a name, whether it
is kept for the scene or for each person in it, and a few words on what belongs
in it.

The narrator is told with every reply what each person here is doing and how
they look, so someone who took a coat off does not have it on again three
replies later. How someone seems is shown to you and not sent, so the narrator
writes a mood from the story and not from a label. Nothing on here is anyone's
thoughts, and nothing sealed is ever shown: a story the app plays by itself is
tracked too, but out of sight.

The scene tracker reads beside the note-taker and never holds up the story. It uses
the note-taker's AI unless you give it another in Settings, where it can also
be switched off. Its rules are on the page of prompts and its switches are with
the other jobs'. It rests while the note-taker is switched off.

Someone who speaks without being there, a voice on the telephone or through a
wall, is not put in the scene for having spoken: the scene tracker says so, with the
words that show it.

**How a place itself has been left.** A window that was broken, a door kicked
in, a room under water: when a reply shows the place itself changed in a way
that will still be so next time, the scene tracker keeps one line for that place,
under "Its state" beside the place's name. It belongs to the place and not to
the scene, so it is gone when the story moves somewhere else and back when the
story returns, in this scene or a later one, and another story of the same
world finds the place that way too, once its own clock has reached that day.
The narrator is told how the place it is writing in has been left. "The world
now" shows the line under each place. It can be written, fixed and let go by
hand like every other line, and nothing a sealed story did to a place shows.

**Replies it has not read.** The scene tracker misses a reply when it was switched
off at the time, when its AI gave no answer, or when the story is older than
the scene tracker itself. "Who is here" then says how many replies of the scene it
has not read, with "Read them now" beside it. It reads them oldest first, one
at a time, in the background, and the story can go on meanwhile. Each is read
as it would have been when it was written, shown how things stood just before
it, and what it finds is laid at that reply's place in the story: anything set
by hand since then still stands, and Undo takes a late reading back with its
reply like any other. "Stop" keeps what was read so far. Three replies running
with no answer from the AI end the reading, which says so and can be asked
again. Only replies that have their notes are counted: a reading belongs to
its reply's notes, so a reply whose notes failed is read when the notes are
taken again, as before. In a scene from before the scene tracker, a time, place or
weather that was changed by hand part-way through has no record of when, so
it is taken as changed now and nothing read from earlier in the scene is laid
over it.

**How it came to be so.** Switched off to begin with; a switch in Settings, under Memory,
below "Scene tracker", switches it on. The "Scene tracker" page then ends with one more
section: for each person and place of the story, every change the scene tracker
wrote down, newest first, each with its scene, the story's clock at that
moment and the words of the story that showed it. Pressing a change opens the
story at that line with those words marked, as Find does. For a person it
holds how they look, how they seem, the world's own fields about people, and
when they came and went. For a place it holds how the place was left. The
world's own fields about the scene have a list too. What someone is doing is
left out, since it changes with nearly every reply, and so are the scene's
clock, place and weather: every step already says when and in which scene it
happened.

It asks no AI anything. The scene tracker already keeps every change with its quote
and the message it is in, and copies nothing into the scene, so the past of a
line is there to be laid out. One rule decides what may be on it: only what
this story itself wrote down, from a reply its player has read or by the
player's own hand. So nothing of another story of the world is here, not even
how another story left a place, which the page above it does show once this
story's clock has reached that day. A story nobody may read yet has no past
at all, a reply that was undone or written again takes its steps with it, and
someone who was deleted is left out until they are put back.

Three things to know. The scene tracker's reader gives one quote for everything it
reports about one person in one reply, so two changes to the same person in
the same reply show the same words. A change made by hand has no line to go
to. And a place's newest step is what this story last showed of it, which can
be older than what the page above says when another story has changed the
place since.

**Its test.** `npm run tracker-test` plays a story whose 42 replies are
written beforehand, so what each one changed is known. The scene tracker reads every
reply, and code marks it: whether the clock moved as the story said, whether
the scene, the weather and the people changed with it, whether looks, the
world's own fields and how a place itself was left were kept up, and whether
anything changed where the story only remembered, dreamed, planned or foretold
it. At the end of each scene it
checks the place, the day, the clock, the weather and who is there. No narrator
writes anything, so the only AI it asks is the scene tracker's own, once for each
reply. Add `-- --stand-in` for a free dry run, `-- --model NAME` to have
another model read. It works in `data/tracker-test`, and since nothing in its
story is hidden, it prints what was missed in full, with what the scene tracker did
write down in those replies and the quotes it gave.

Its test has been played with a real AI in four rounds (25 December 2026, at
low effort). Read by the connection's default model it passed every time with
every count full: 42 of 42 replies read, a reading taking about a second and
a half. Read by a small fast model (claude-haiku-5-5) it did not pass the
first two. In the first round it slipped four times in 42 replies: it heard a
clock strike the hour and wrote down a few minutes, took dusk for the rain
stopping, and saw someone leave but gave a quote that was thrown out; the
fourth was the answer sheet being too strict. The rules were sharpened (T18),
and in the second round its clock and weather were right throughout. What it
still got wrong was who is left behind and who comes along when the scene
moves, and how a newcomer is dressed. The rules were sharpened again for those
(T20), and in the third round it passed too, every count full, a reading
taking under three seconds at about a fifteenth of the cost. One report of its
42 was thrown out by the quote check, and nothing was lost by it. In the fourth
round, played after the rules gained one sentence about how long a line may
be, the default model passed again with every count full, and the small model
missed one reply of the 42: it took the daylight leaving a window for the
weather, the slip of its first round, and the wrong weather lasted to the end
of that scene. So the small model sits on the edge of this test, passing one
round and missing a reply in the next, where the default model has passed all
four with every count full. A passing run is one story, not proof it always
passes; and both rounds of sharpening were made after seeing this very story,
so a story it has not seen is the fairer test (the second test, below).

A fifth round followed a mend for that slip (T25): the rules now say what
weather is, and the app throws out a weather that is only the hour. The
default model passed again with every count full. The small model was played
three times and passed all three: the weather was right throughout and every
scene's end was right, and the one count below full marks in any of them was
a changed look written down four times of five, inside its bar. The app's new
check never had to act in those three, because the slip did not happen: the
sentence in the rules may be what did it, or three rounds may have been lucky,
and the check is there for the round where the sentence is not enough.

**Its second test.** `npm run tracker-live` is the other half. The first test
knows what every reply changed because its replies are written beforehand; a
narrator's own prose is longer and looser than that, and nobody has read it
before the scene tracker does. So here a script only says what the player does, for
24 turns in the same world: the narrator writes the story, and the scene tracker
reads each reply as it does in play. Each reading then goes to the judges
(four models, each alone). They are shown how things stood, the passage and
what the scene tracker wrote down, and say which of those changes the passage does
not show, and which plain changes of time, place, weather and company it
missed. Each change is decided by itself, by more than half of the judges;
exactly half is a tie, printed for a person to read. Code checks that the
clock never ran backwards. Add `-- --stand-in` for a free dry run with no
judges, `-- --turns 12` for a shorter story.

Its first real run (25 December 2026, on the owner's PC, the narrator and the
tracker both on the connection's default model, 6 minutes, $0.83 before the
judges) passed: all 24 replies read, 96 changes written down, none that more
than half of the judges found the passage did not show, no plain change
missed, the clock never backwards, nothing thrown out. Six lines split the
judges two against two, and all six were of one kind: a long line about how
someone looks, a hurt, or how a place has been left, which carried earlier
details forward beside the new one. Two things followed. Such a line had
grown, reply by reply, until it was cut off at its length in the middle of a
phrase; a line that runs over now ends after its last whole clause, and the
reader is told that a line takes the place of the one before and must stay
short. And the judges could not see the line as it stood before, so half took
what it carried over for something made up; they are now shown the lines as
they stood and told not to judge what is carried over.

Its second real run, the same day on those mends (6 minutes, $0.77 before the
judges), passed as well: all 24 replies read, 82 changes written down, none
found not shown, no plain change missed, the clock never backwards, and no
line split the judges this time. One report was thrown out by the app, because
it would have turned the clock back. No line ended in the middle of a phrase.
The reader does not hold the 25 words to the letter: four lines of 59, all of
them about how the boat had been left, ran to between 26 and 29. Two runs of
one script are not proof it always passes.

Its third real run, the same day with the weather mend in place (6 minutes,
$0.80 before the judges), passed as well: all 24 replies read, 89 changes
written down, none found not shown, no plain change missed, the clock never
backwards. The app threw out one report, of someone who was in the scene
being only heard. Two lines split the judges two against two, a place and a
leaving; nobody has read those two, and counted against the run they would
still leave it inside its bar.

It has also been timed over a scene of 1,000 replies and over a world of six
stories (with the stand-in, in the build's own workspace, not on a PC). What
grew faster than it should was mended: on a long story the scene view is read
in a few thousandths of a second (T21).

## Reputation

Off until you switch it on in Settings ("Reputation").

What your character does gets about. With this on, the narrator is told, for
each person in the scene, what they could have heard of it by now, and who has
heard nothing at all. It is the question the world already asks about news,
turned round: would this have reached them?

- Where it happened, within the hour. In the same part of the world, within a
  few hours.
- Someone who knows your character, or anyone else it is about: a few days,
  wherever they are.
- News for the whole world: about a week. Anyone else: never. A stranger who
  has heard nothing does not know your character's name.
- Someone met before gets only what has reached them since you last met.
- What only those who were there know stays with them.

The page of the character you play then has a tab, "Reputation", with who has heard what, what has got
about and how far, and what is still being kept. "Hush it up" keeps a thing to
those who were there, and "Let it get about" does the opposite, for every
story in the world.

It asks no AI anything. It adds a few lines to what the narrator is sent with
a reply. The code is in `src/server/rules/wordof.ts`, the page in
`src/web/screens/WordOfYou.tsx`, and the reasons in `docs/decisions.md` under
"Word of you". It has been played with a real AI once, in the test below.

**Its test.** `npm run word-test` plays a scripted story of 10 turns in six
scenes, in a made-up river valley. In the first scene the player's character
shows up a cheating corn dealer in front of a whole market, and then does
something only a friend sees. After that they meet four people who could have
heard of the first and one who could not, and never bring it up. Code counts
whether the narrator was told the right thing about each of them, whether the
secret ever stood in what it was told, and how the two deeds came onto the
world's list. The judges read whether those who could have heard act like it,
and whether those who could not know stay ignorant. The story is told twice,
with the switch on and off, so the report shows what the switch adds; the
judges are not told which is which, and every reason they give is in the
report. To pass, with the switch on: nobody knows what they could not, and two
in three of those who could have heard act like it. 22 requests for a reply,
about 32 for notes, and at most 64 short ones for the marking; the scene tracker and
the two heads are left out. Add `-- --stand-in` for a free dry run, or
`-- --on-only` to leave out the second telling and half the requests. It works
in `data/word-test`, so Cerberus can stay open. It ran once with a
real AI, on 25 December 2026, and passed. With the switch on, 4 of 4 people who
could have heard acted like it and nobody knew what could not have reached
them. With it off it was 2 of 4, and one man cut off from all news spoke of it
twice. That is one telling of one short story each way.

## Schedules

Off until you switch it on in Settings ("Schedules").

Left to itself a story leaves its people standing where you last saw them. With
this on, everyone in a world can have a day: a few lines of where they usually
are and what they are at, by the hour and the day of the week. The app works
out who would be where at the hour your story has come to, and the narrator is
told what bears on the scene:

- who here is at their own work, and until when;
- who here has somewhere else to be, or will have within the hour;
- who is not in the scene and might walk in, because their day has them here;
- that a place is empty at this hour, and who is there next;
- where someone you have just spoken of would be.

It is habit, not fact, and the narrator is told so: whatever the story has
shown wins. Nothing is said of the person you play, of someone who has left the
scene, of someone who is in the middle of another story at about that hour, or
of the dead.

A world gains a page, "Schedules", where days are written and changed. You can
write them by hand. Or tick some people and press the button, which makes one
request to the note-taker's AI and shows you what it wrote; nothing is saved
until you keep it. The Schedules page gains a top part, "At this hour", with who would be
where. When you begin a story or a scene, a line under "Who is there" says whose
day has them at that place then, and ticks them if you press it.

Apart from that button no AI is asked anything. With the switch on, a few lines
are added to what the narrator is sent with a reply; with it off, what is sent
is what it was before. The sums are in `src/shared/days.ts`, what the narrator
is told in `src/server/rules/days.ts`, the button's request in
`src/server/rules/dayplan.ts`, the pages in `src/web/days/`, and the reasons in
`docs/decisions.md` under "Days of their own". It has only been played with the
stand-in, never with a real AI.

## Playing from another device

Cerberus runs on one PC and stays there, with your keys and your worlds. It
can also be opened from a phone or another computer, through a free tunnel
from Cloudflare. It is all on the **Phone link** page, among the words down the side and a
section of Settings: one switch, a code for the phone's camera, who is signed
in and what happened at the door. The first time it is set up at the PC.
After that a signed-in device has the page as well.

1. At the PC, open **Phone link**.
2. Set a password of at least 15 characters, or press **Make one for me**.
   Keep it somewhere safe: Cerberus cannot show it again.
3. Press **Switch on**. The tunnel needs Cloudflare's tunnel program,
   `cloudflared`. If the PC does not have it, the page says so and offers
   **Get it for me** (see below).
4. After a few seconds a QR code appears, with an address ending in
   `trycloudflare.com` under it. Point the phone's camera at the code, or
   open the address on the other device, and sign in.

While the link is on, the word **Phone link** says "on" on every page that
lists it. **Switch off** closes the door at once.

Cloudflare's tunnel program:

- **Get it for me** fetches it only when it is pressed.
  Cerberus asks GitHub which release of `cloudflared` is the newest, takes the
  one file for this kind of computer from
  [Cloudflare's own releases page](https://github.com/cloudflare/cloudflared/releases/latest)
  (about 60 MB; it is where
  [Cloudflare's downloads page](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/)
  links to), and compares what arrived with the SHA-256 published for that
  file. A file that differs is not kept. Nothing is installed: the program is
  kept in the data folder, under `programs`, and nothing but the request for
  the file leaves the PC.
- It works on Windows and Linux. On a Mac, and for anyone who would rather do
  it by hand, the page lists the steps: get the installer from Cloudflare's
  downloads page and run it.
- Cerberus looks for the program beside itself first (`cloudflared.exe`), then
  for the one it fetched, then where the PC keeps its programs. A program you
  installed yourself is used as it is and is yours to keep up to date. The one
  Cerberus fetched has a **Fetch the newest** button in Settings; Cloudflare's
  program does not update itself on Windows.
- Setting `CERBERUS_CLOUDFLARED` names the one place to look, and nowhere else
  is looked at.

The code is drawn by Cerberus itself, on the PC. The address is never sent to
anything outside to be made into a picture. It holds the address and nothing
else: whoever scans it is still asked for the password.

On an Android phone, press **Full screen** at the top of any page to take the
browser's own bars away; **Leave full screen** or the phone's Back brings them
back. Cerberus can also be installed as an app from an address that stays the
same. The tunnel's address does not, and Chrome refuses to install from an
address it has marked as dangerous.

What keeps it safe:

- Nothing is answered without the password. Five wrong ones in a row start a
  wait of a minute, each one after that doubles it up to an hour, and the
  twentieth shuts the door until you open it again, at the PC or from a device
  that is still signed in. Settings shows every wrong try.
- A saved key is never shown again on any screen, only its last four letters.
  From another device it is never sent anywhere new either: pointing a
  connection or a voice service at another address there takes typing the key
  again.
- A new password, set from another device, takes the one in use. A wrong one
  counts as a wrong try. That device stays signed in; every other is signed
  out.
- A device stays signed in for a week without use and a month at most.
  Settings lists the devices that are signed in and can sign any of them out.

A device that has signed in can do everything the PC can: add and change AI
connections and voices, edit the prompts, bring in and delete worlds, and
delete one for good. So keep the password to yourself, and sign out a device
you no longer have. Switching the link off, or fetching a newer tunnel
program, cuts off the device that asked, so it asks first there.
- A reply is written on the PC. If the phone locks or loses its signal half
  way, the reply is finished and saved all the same, and the phone shows it
  when it comes back.

What to know about the tunnel, all from
[Cloudflare's own page](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/):

- One request can be 100 MB at most, so a larger world backup is brought in at
  the PC.
- The address is a new random one every time the tunnel starts. Scan the
  code before you leave the PC. If the PC restarts while you are out,
  the new address is on a screen you cannot see.
- Cloudflare makes no promise that a free tunnel stays up, and means it for
  trying things out, not for a public site.
- It does not work while a `config.yml` file sits in the `.cloudflared`
  folder of your user folder. Cerberus says so if that is the reason.
- It does not carry the live stream the play screen normally uses, so on the
  other device a reply appears a few words at a time, a little less smoothly
  than on the PC.

On the PC itself, the door for other devices also answers at
<http://localhost:42071> while it is switched on. That is a way to see what
another device sees without a tunnel.

## Reading a story aloud

Cerberus can read a reply aloud. It is off until you switch it on, and while
it is off nothing is ever sent to a voice service.

**The quickest way: Cerberus's own voice.** In Settings under "Voices", at
the PC Cerberus runs on, the first card is a voice Cerberus runs itself: no
key, no other program to keep open, nothing to pay, and nothing it reads
leaves the PC. It reads English only, in ten voices. Its files (about
263 MB) are not part of Cerberus. Press "Download the voice", read what its
makers forbid it to be used for, and press the button under that; it is
fetched once from huggingface.co into the data folder, under `models`, and
works with no internet after that. "Try it" has it read one line and says
how fast it is on your PC. Then tick "Read stories aloud". "Remove" takes it
off the PC again. Nothing is ever downloaded unless you press that button.
`npm run voice-test` tries it without the screens (add `-- --download` to
fetch it first).

It has not yet been run with the real model by anyone: it was built and
tested with a stand-in. If the first download or "Try it" fails, the card
says why.

**Or set up a voice service**, in the same place:

1. "Add a voice service" and say what kind it is:
   - **ElevenLabs.** Paste your ElevenLabs API key. Leave the address empty.
   - **Google's Gemini voices.** Paste a Gemini API key. Leave the address
     empty. It reads with `gemini-3.8-flash-tts` unless you name another model.
   - **A voice program or service that answers the OpenAI way.** This is how
     voice programs that run on your own PC answer (Kokoro and others), so a
     voice can cost nothing per word. Give its address, for example
     `http://localhost:8880`. Most need no key.
   - **A pretend voice.** It hums in place of words. It costs nothing and
     needs nothing, and is there to try the screens with.
   "Test it" asks whether the service is there and takes the key. It reads
   nothing aloud and costs nothing.
2. Pick "The Narrator's voice" and press "Hear it". That reads one fixed
   sentence, which is the only thing a voice service is ever sent besides the
   lines you ask to hear.
3. Tick "Read stories aloud".

A person can be given a voice of their own on their page in the world, under
"Voice when read aloud". Without one they are read in the Narrator's.

**Custom voices, with Google.** Google keeps voices you made yourself with
your Gemini key: up to 200 of them, each for a year. They belong to the key,
not to a program, so a voice made elsewhere with the same key is offered here
too, first in every list of voices, under "Your custom voices". On a Google
voice service's card "Custom voices" lists them with the day each
runs out, and makes and deletes them:

- **From a description.** Give it a name and say how it should sound. Google
  makes the voice and sends a short sample. Keep it, or press "Not this one,
  delete it" and try other words.
- **From a recording.** For your own voice, or that of an adult who is with
  you and agrees: 10 to 30 seconds of them speaking, and a second recording
  of them saying Google's agreement sentence, which the page shows. Record
  both there or choose sound files. Google checks that one person speaks in
  both, and makes no voice when it finds otherwise. Cerberus keeps neither
  recording.
- **Delete** asks first. The voice is then gone for every program that uses
  the key. A person who was read in it is read in the Narrator's voice.

None of this has been tried against Google itself yet, only against a
stand-in built from Google's own pages, and Google's price list had no line
for making or keeping a voice when it was read (26 December 2026).

**Use it.** Every row of a reply has a play button at its corner. Press it
and the reply is read from that row to its end: each person in their own
voice, everything else in the Narrator's. The row being read stays bright and
has a stop button. Play on another row moves the reading there. It ends by itself
at the end of the reply, when you leave the story, and when a new reply starts
being written. A press always shows at the button: it fills under your finger,
a ring turns round it while the voice is on its way, and if nothing can be
read, the reason is written at the top of that row.

Two more things are in the same part of Settings, each off until you tick it:

- **Read new replies by themselves.** A reply is read as soon as it is
  written, on the screen that asked for it and on no other, so a window left
  open on the PC stays silent while you play from a phone. A reply you
  stopped is not read. "By itself, read at most" limits how much is read
  without a press in one visit to the page, from about 5 minutes of reading
  to no limit; it starts at about 20 minutes (20,000 letters). When the
  limit is reached the page says so once, and the play button still reads any line.
- **Read on into the next reply.** Reading goes on past the end of a reply,
  through the replies after it, until the story's newest words or until you
  press stop. What you typed yourself is passed over. The page stays where
  you have it: the row being read is lit, and nothing scrolls by itself.

**What is sent, and what never is.** Only a paragraph of a narrator's reply,
as the story holds it, and only when you press play, or, if you ticked
"Read new replies by themselves", when a reply you asked for is written. Your own lines, your
private notes to the narrator, the prompts, a preset's text, what the heads
thought, memory notes and anything sealed are never sent: the screen names a
reply and a paragraph by number and the PC takes the words from the story, so
there is no way to ask for anything else. A saved key is never shown on any
screen but for its last four letters. Sound is never saved to
the data folder. With Cerberus's own voice nothing is sent anywhere at all:
the words are read on the PC itself.

**What it costs**, as each service listed it on 2026-12-25. Prices change, so
look at the service's own page before you rely on these:

- ElevenLabs charges by the letter: 4 to 8 US cents per 1,000 letters
  depending on the model. A reply of three paragraphs is about 1,200 letters.
- Google charges for the sound it makes: `gemini-3.8-flash-tts` at 9 US
  dollars per million tokens of sound until 31 December 2026 and 18 after,
  at 25 tokens a second. That is about 1.4 cents a minute of speech now and
  2.7 from January. The lighter `gemini-3.8-flash-lite-tts` is 6 dollars and
  then 12. Google also lists a free tier.
- A voice program on your own PC costs nothing per word.
- OpenAI's own speech models were listed as closing on 6 January 2027, so
  that kind is meant for voice programs and for other services that answer
  the same way.

A line heard twice in the same voice is asked for once, until Cerberus is
closed or the voice service is changed.

**Not tried yet.** Every test uses a stand-in voice service or the pretend
voice. No real voice service has been asked anything, so how each one sounds,
how long a line takes, and whether each still answers exactly as its
documentation says are unknown until a key or a voice program is added.

## Pictures

Cerberus can draw a person's portrait, and the moment a reply tells of, with
[ComfyUI](https://github.com/comfyanonymous/ComfyUI): a free program that runs
picture models on your own graphics card. It is off until ComfyUI's address is
saved in Settings, under "Pictures".

- **Where ComfyUI runs.** On the same PC the address is usually
  `http://127.0.0.1:8188`. On another computer it is that computer's name or
  number, and ComfyUI there has to answer other computers. Don't open it to
  the internet: it has no password. A private network such as Tailscale is the
  safe way. A phone never needs to reach it, because only Cerberus asks it
  anything.
- **Ways to draw.** Two are there from the start: Anima, picked for portraits,
  and Moss Image, picked for scenes. Their files are not part of Cerberus. If
  yours go by other names, Cerberus looks for them when the address is saved,
  and "Change" lists what ComfyUI has. Anima's own licence forbids commercial
  use of the model. Moss Image needs ComfyUI 0.42 or newer.
- **A workflow of your own.** "Add a way" takes a file saved with Export (API).
  Cerberus fills in `%prompt%`, `%negative_prompt%`, `%width%`, `%height%` and
  `%seed%`, and also `%steps%`, `%scale%`, `%sampler%`, `%scheduler%`,
  `%denoise%`, `%model%`, `%clip%` and `%vae%`.
- **Portraits.** "Draw a picture" on a person's page. It is shown before it is
  kept.
- **Scenes.** "Picture this" beside a reply. The note-taker's AI describes the
  moment from what your own screen shows and nothing else, and the picture goes
  under the reply, for that version of it. It is kept in the world's file, so a
  backup has it. Settings can draw one by itself every few replies.

## Where your stories are

Everything is saved in the `data` folder next to this file, on this PC only:

- `data/settings.graph` holds the settings and the AI connections, including any keys.
  On Windows the keys in it are encrypted.
- `data/keys.lock` is what unlocks them. It opens only for the same Windows
  account on the same PC.
- `data/backups/` holds the backups Cerberus makes by itself, a folder per world.
- `data/app.db`, if you have it, is where an earlier Cerberus keeps the same.
  It is read at each start and never changed: what was changed there since, and
  not here, is taken over.
- `data/graph/` holds one file per world, with every story in it.
- `data/graph/deleted/` holds the worlds you deleted, whole, until you put
  them back or delete them for good.
- `data/worlds/`, if you have it, holds your worlds as an earlier Cerberus kept
  them. They were copied over the first time this version started, and are
  never changed. An earlier Cerberus still opens them, and finds them as it
  left them.
- `data/window/` and `data/logs/` belong to the app window: where the window
  was and how big, what its page engine keeps for itself, and the log. Neither
  holds any of your story, and both can be removed while Cerberus is closed.
- `data/models/` holds the small model for search by meaning, once you have downloaded it.

**Backups make themselves.** A world that changed is backed up about ten minutes
after you stop playing, and about once an hour while you play. The newest three
are kept, then one a day for a week and one a week for a month. "Backups" in
Settings lists them, brings one back as a new world, and takes a second place
to copy them to: another drive, or a folder a cloud service watches. Pick one,
because a backup on the same disk is lost with that disk. Settings and
connections are not in these; they are copied before each update.

To back up by hand, copy the folder, or use "Save a backup" on a world's page to get
that one world as a single file. "Restore a backup" on the Worlds page adds
such a file back as a new world, beside the one it was saved from; the list
says which of the two came from a backup. The file can only be read by
restoring it, on this PC or any other. That keeps it from being read by
accident; it is not a lock, and there is no password to lose. Backups made
before this, which any database program could open, are restored as before. A
Cerberus from before this can't restore the new ones. The folder is never added to the repository.
An API key is kept in `settings.graph`, encrypted on Windows, and is never shown again after you save it. Only
its last few characters are, so you can tell keys apart. Moved to another PC or
Windows account, the folder keeps every story, but each key has to be typed
again. The same goes for returning to a Cerberus from before the encryption. It
does not protect a key from another program running under your own account.
Copies from before the encryption (`data/app.db`, `data/kept-before-update/`)
still hold keys as they were typed until you press "Clear old keys" under the
connections in Settings.

### A story as a file

"Save as a file" beside a story on its world's page gives you the whole story
as one Markdown file, named after the story. It reads as it stands in any text
editor, and a notes app such as Obsidian shows it as a page: each scene under
its own heading with the day, the hour and the weather beneath it, a speaker's
name in bold before what they say, your own lines set off as quotes under the
name of who you play, and a message, a letter, a note or a sign set off under
the words that say what it is. The top of the file is a short block of
properties (title, world, who you play, when it was saved, how many scenes and
replies, who speaks in it) that notes apps can list and search by.

Only what you have already been shown is in it: the story's words as they now
read, with the version of each reply that is showing. Private notes to the
narrator, memory, and anything sealed are never in the file. It is a copy to
keep or to read elsewhere. It cannot be brought back in as a story; a backup
is for that.

### Deleting, and putting back

A story, a person, a place or a whole world can be deleted from the screen.
Each asks first, and says what goes, what stays and how it comes back.

- **A story**: "Rename or delete" beside it on its world's page. It leaves the
  list and can't be opened. What the world learned while it was played (its
  memory notes, what has happened, what people are saying) stays.
- **A person**: "Delete this person" at the foot of their page. They leave the
  world's people and any scene they are in, and the narrator is no longer told
  about them. Someone you play in a story can't be deleted while that story is
  there.
- **A place**: "Delete this place" at the foot of its page.
- **A world**: "Delete this world" under About this world.

None of these destroys anything. Under each list is what was deleted from it,
with **Put it back**, which brings it back as it was. A deleted world's file is
moved into `data/graph/deleted/`. The one step that can't be taken back is
**Delete for good**, beside a deleted world on the Worlds page.

Cerberus answers only on this PC. Nothing else on the network can reach it yet.

## How the tests are marked

Much of what a test measures is counted by code: what was sent to the
narrator, what was written down, when. What an AI wrote can only be judged by
reading it, and one AI reading another's work can be wrong in its own way. So
every answer that needs reading goes to a panel of judges. Each is asked
alone, through the narrator's connection, with the same rules and the same
answer, and never sees what another said. More than half of the verdicts
given decides. Where no verdict has more than half, the answer is a **tie**:
neither right nor wrong until a person has read it.

The usual judges are `claude-opus-5-6`, `claude-opus-5-5`, `claude-opus-4-6`
and `claude-fable-5-2`. Name others in `CERBERUS_JUDGES`, separated by
commas. Before a run, each judge is asked one plain question. A judge that
does not answer it, or that turns out to be another model answering under its
name, is left out and the report says so. If none can take part, the
narrator's own AI marks alone and the report says that too. Judges that are
much alike often err together, so four that agree prove less than four
independent readers would. What the panel buys is narrower: one judge's slip
no longer decides a run, and where they split, it shows.

A judge is told what a reader of the story would know. The liar test hands
over the day and time each scene is set, because an answer such as "the day
before yesterday" is right or wrong only by the calendar.

A run ends one of three ways, in words and in what the command gives back to
a script: **passed** (0), **not passed** (1), or **undecided** (2), which
means that only ties stand between it and a pass.

| Add to the command | What it does |
| --- | --- |
| `-- --roll-call` | Only finds out which judges can take part, and stops. One small request to each. For the liar, Knife, world and rule book tests |
| `-- --stand-in` | A free dry run with no AI. Only what code decides is measured |
| `-- --detail` | Saves every reply in full beside the report, which gives away what the story hides |
| `-- --remark <file>` | Plays nothing. Has the judges mark again the replies a finished run of the liar, Knife or rule book test saved |
| `-- --recheck <file>` | Plays nothing. Checks a finished run of the world test again from the sealed file it left, on a copy of the world it played in |
| `-- --settle <file>` | Plays nothing and asks no AI. Takes a finished run of the world test as the judges read it, tries every line they were split on both ways, and says whether the run has a verdict after all |

A real run of the liar, Knife or world test also leaves a file ending in
`.sealed` beside its report. It holds every reply and every judge's vote,
encoded so that opening it gives nothing away by accident. It is what
`--remark`, `--recheck` and `--settle` read, and what a tie is settled from.

The world test settles one kind of tie by itself. When the judges are split
on whether a line says a planted event, it tries the line both ways. If
nothing the checks find is different either way, the line holds no verdict
up, and the report counts it under "Lines they were split on that change
nothing, read either way".

### The test scenes

`npm run scenes` plays five fixed little stories and sets what came of them
beside the run before: a dull evening in an inn, a player who keeps winning,
an innkeeper who lies, someone who comes back after a year, and one mystery.
The player's lines never change and the heads' dice fall the same way, so what
differs is what was changed in between, or the AI's own mood. That is why each
is played twice or more.

Code counts the length of the replies, the tension, when a head acted and
whether the story showed it, and how much was sent. What has to be read goes to
the judges as a yes or no question. No scene passes or fails. Change one thing
at a time, give the run a name with `--name`, and read the scenes before
trusting a number: they are saved whole.

With an AI it is about a hundred replies and twenty questions for the
judges. `--only tavern --times 1` plays one scene once, and `--stand-in` plays
for free.

## The rule book

Cerberus carries the System Reference Document 5.2.1, the 2024 tabletop rules
that anyone may use: every class, spell, creature, magic item and rule, all 364
pages, in `rulebooks/srd-5.2.1`. "Rule book" in the index opens it to read and
search.

No world plays by it unless you turn that on. A world's own "Rule book" page
has the switch, and it starts off. Turned on ("Light"), the app keeps a sheet
for each person (six ability scores, a Proficiency Bonus, the skills and saving
throws they are proficient in, any skill they have Expertise in, and the tools
they are proficient with), which
can be typed in, filled from one of the book's 336 stat blocks by name, or
started from a class, a level, a background and a species the way the book
makes a character,
and rolls ability checks and saving throws by
the book: against its difficulties, with Advantage and Disadvantage, with
the book's fifteen conditions counted in, and with one of its thirty-seven
tools where a thing is done with one. "Roll" under the line you write on
opens a screen for it, filled in from the story and from the line you have
begun: one small request to the note-taker's AI says which roll is called for
and how hard it is, and you roll it, change it or pick another. The result
goes into the story and the narrator has to write from it. Whenever something
uncertain is attempted, the narrator itself stops and calls for a roll: the app
throws the die at once and the narrator goes on from how it came out. It can't
be skipped, except in a fight. Turned off again, a story goes on exactly as it did before.

The switch has a third position, "Full", which is Light with Hit Points: a
sheet also says how many someone has, their Armor Class, speed, Initiative and
the damage they resist or are vulnerable to (typed in, taken from a stat
block, or worked out from a class and level), and "Hit Points" under the line
you write on deals damage and healing by the book, with falling at 0, Death
Saving Throws and dying as written. Your own character is not killed by a die
unless you tick that the dice may. The narrator is told who is hurt, down or
dead in words, never a number. "Attack" beside it rolls an attack against
Armor Class and, on a hit, its damage: a sheet lists what someone strikes
with, taken from a stat block, from the book's weapons, or typed. "Fight"
rolls Initiative for everyone in it, keeps the order, the rounds and whose
turn it is, rolls a dying person's Death Saving Throw as their turn starts,
and can play someone else's turn for you. "Cast" casts a spell from a sheet:
the app spends the spell slot, rolls the spell attack or each target's saving
throw, deals the damage or the healing where the spell's own words say what
it is, keeps track of who is concentrating on what, and hands the narrator
the spell's text from the rule book. "Attack" and "Cast" open screens of
their own, filled in from the story and the line you have begun as "Roll" is,
with one small request to the note-taker's AI each time. "Hit Points" and
"Rest" open screens too, filled in by the app itself with no AI request. A sheet's spellcasting comes from a stat
block, from a class and level, or is typed. "Rest" takes a Short Rest or a
Long Rest: a Short Rest spends the Hit Point Dice you say and heals by them,
a Long Rest brings back Hit Points, Hit Point Dice and spell slots, and
neither is taken while a fight is on. A Long Rest also takes one level of
Exhaustion off whoever has it: the card reads the lower level, or is taken
off them at level 1, and Undo gives the level back. A tick on the Rest
screen keeps Exhaustion that comes of hunger or thirst, and a Ranger of
level 10 loses a level on a Short Rest too. Exhaustion slows as the book
has it: 5 feet off their Speed for each level, in every move a fight
counts, and the fight's screen says why. A condition card of the rule book's
that somebody has when a fight begins, or is given during it, is named on
their fighter there, beside what the fight itself left on them. A sheet can also list the features of a
class, a species or a stat block that are always on and change a roll, such
as Reliable Talent, Danger Sense, Evasion, Improved Critical or a Halfling's
Luck. There are twenty-five, each applied by the app wherever the book says it
applies and named in the roll's own line; a sheet started from a class or a
stat block ticks its own.

What a species gives is played as well. An Orc who would fall to 0 Hit Points
is left at 1, once before each Long Rest. An Orc's Adrenaline Rush, a Dwarf's
Stonecunning, a Goliath's Large Form, a Dragonborn's Breath Weapon and
Draconic Flight are under "Features" with what is left of each. A Halfling, an
Elf and a Dwarf have Advantage on a saving throw against being Frightened, Charmed or
Poisoned: the narrator says what a roll is against when it asks for one, a
spell says it by itself, and "Roll" has a tick for it.

Some species let a character choose: a Goliath one of six giants' gifts, a
Dragonborn their dragon, an Elf or a Gnome a lineage, a Tiefling a legacy, a
Human their size and one more feat. It is asked in the steps that make a
character, and on the sheet of anyone made earlier. Once saved it stays, as the
book has it: only a High Elf's cantrip can be replaced, after a Long Rest, and
one spell of Magic Initiate with each new level. An Acolyte's and a Sage's
Magic Initiate and the feat of a Warlock's Lessons of the First Ones are asked
and played the same way. The app then plays it: the
gift's damage and its count, the breath's saving throws, the spells they are
born with, and a Human's Heroic Inspiration, one die thrown again after each
Long Rest. When a roll the narrator asked for fails, it waits for that choice.

The Fight panel can also bring opponents in straight from the rule book.
Under "Opponents from the rule book" you look a stat block up by name, say
how many, and press: each becomes a person of the world with the stat block's
sheet, comes into the scene, and joins the fight against you if one is on.
Folded away in the same panel, "How hard this fight is by the rule book" does
the book's own sums (the XP of everyone against you, held against the book's
budget for the levels of everyone with you), with the book's warnings when there are many opponents or
one far above your level. That is for you to read, if you want to know.
None of it is sent to the narrator, and it changes nothing by itself.

At the top of that part, "Fill in from the story" asks the AI once to read
the latest of the story and name who you are up against, as stat blocks of
the rule book, and how many of each. Its answer fills the list; it brings
nobody in. Change a number, leave one out, look another up by hand, then
press the same button as ever. A name the AI writes that the rule book has no
stat block for is left out and said. Each press is one request, counted on
the story's Time and cost page.

A fight has a screen of its own. When it comes to blows in the story, the
narrator says who is in it, the app brings them in from the rule book and
rolls Initiative, and the red crosses to the fight. Press a move, then press
whom it is for. The enemies play their own turns; on a teammate's turn you
choose for them or let them decide. The app shows what
is left of a turn (action, Bonus Action, moving, Reaction) and refuses what the
rules do not give, and weapon masteries happen by themselves. In the box at the
bottom you tell the narrator anything else you do, such as getting behind a
cart or giving first aid: it answers in short, the app rolls when the rules ask
for it, and it counts. Guarding yourself is the Dodge action, as the book has
it: until your next turn attack rolls against you by anyone you can see have
Disadvantage and your Dexterity saving throws have Advantage, neither while
you are Incapacitated or your Speed is 0, and your card says that you guard
yourself. "Say it to your team instead" calls the line to them,
and one or two call back; someone told whom to go for goes for them. When it is over, the story gets a few sentences that say how it
went, and the narrator reads those and not the rolls, which stay underneath
as "Blow by blow". "Fight" under the line begins one yourself, on a screen
that already has everyone in the scene on a side.

A fight begins on a map drawn from the story's own words, whether you begin it
or the narrator does. Pick another under "Where it is fought" as you begin it, or
with "Change the map" at any time: one of six ready ones, or one you drew
yourself on the world's "Maps" page, in the Atlas. Pick "No map"
there to go without, and that world's next fights do too. Press a lit square to
see the way there, what it costs and who could strike at you for leaving, then
press the button to walk it. Press an enemy to see how far they are and what
covers them; if your blade does not reach, you walk up first. The app measures
every step, blow, shot and spell in 5-foot squares, and the enemies walk by the
same rules. A spell with an area is laid on the ground: slide it with a finger
or the mouse, see who is caught, and cast. Webs, grease and the like stay on
their squares, for whoever walks in. The spikes of a Spike Growth deal their
2d4 for every square of them somebody steps onto: the way under the map says
how many times before you walk it, and an enemy takes no way through them
that could bring them down. A finger or the mouse moves the map, two fingers or the wheel make
it larger. A fight without a map plays as before.

Someone in a fight stands with you or against you, and can change sides while
it is on. "Play their turn" has them do what they are good at: every attack
their class has, a spell where one does more, a healing spell for a friend who
is dying.

People carry things. "Belongings" under the line you write on lists what
someone has and their coins, and changes it, with what your own line pays or
gives up written in already; "Belongings" beside a person
under Characters is the same list, to write by hand. The narrator is told what is
carried. When it writes that something changed hands, you are asked, and
nothing moves until you say yes.

A weapon is held to what the rule book asks of whoever holds it. A Heavy
weapon in hands too weak for it, a Strength or for a bow a Dexterity under
13, is rolled with Disadvantage, and "Attack" says so before the roll.
Nothing that takes two hands is used with a Shield on, and nothing is
loaded: the attack is refused, and the Shield comes off on the sheet, where
it says what they wear. Each shot takes an arrow, a bolt, a bullet or a
needle from what they carry, for anyone whose belongings are written down,
and with none left there is no shot. After a fight, "Belongings" offers to
gather half of what was shot, rounded down; the rest is lost.

A character's class is given on their own page. In a world played by the
rule book, a person's page under Characters has "Class and level" with "Give them
a class", and the sheet it opens begins with the class and the level: choose
them, and everything a character of that class and level has comes with it.
The sheet then lists what the class gives, feature by feature, with how the
app plays each. The loose numbers wait under "Change the numbers by hand".

A character is made on pages, one question at a time: race, class,
background, ability scores, skills, the class's own choices, spells,
equipment, and a last look over all of it. Every option says what it does
before it is chosen, with the rule book's whole text a press away, and the
list of pages shows what is still open. They ask how the six scores are made
(the Standard Array, Point Cost, or typed in) and what raises them, which
skills and tools, what the class itself chooses (a Fighting Style, the
weapons whose mastery they use, a Cleric's or a Druid's order, a Sorcerer's
Metamagic, a Warlock's invocations, and from level 3 the subclass the rule
book prints for the class), the class's and background's starting equipment,
and for a spellcaster which spells. Only the class's own spells are offered,
only of a level they have spell slots for, and only as many as the class's
table gives; the spells a class always has prepared are put on the sheet
beside them. Armor Class, Hit Points and the attacks are worked out as you
pick. The last page saves the character, or puts it on the sheet to change by
hand first. Closing the pages loses nothing while the app is open: they are
carried on where they were left, and a phone's Back goes to the page before.
"Fill it in quickly instead" takes the book's suggestions from four boxes.
No AI is asked anything.

A class is played, not only written down. "Features" under the line you
write on holds what the class lets them use at their level, with what is
left of each: a Barbarian's Rage, a Bard's Bardic Inspiration, a Cleric's and
a Paladin's Channel Divinity, a Druid's Wild Shape, a Fighter's Second Wind
and Action Surge, a Monk's Focus Points, a Paladin's Lay on Hands, a
Sorcerer's Sorcery Points, a Warlock's Magical Cunning, a
Wizard's Arcane Recovery. Using one is a line in the story, the app counts
it, a Short or a Long Rest brings back what the book says it brings back,
and Undo takes a use back. What a class adds to a hit is a tick on "Attack"
(Rage Damage, a Berserker's Frenzy, a Rogue's Sneak Attack, a Hunter's
Colossus Slayer, a Devotion Paladin's Sacred Weapon), and the app rolls the
dice. A tick is held to the rules: what the book gives once a turn is given
once a turn in a fight, Sneak Attack wants a Finesse or a Ranged weapon, and
a Barbarian's Reckless Attack gives Advantage to them and to whoever strikes
at them until their next turn begins. Great Weapon Fighting and Savage
Attacker change the weapon's own dice by themselves. A raging Barbarian takes half damage from weapons and has Advantage on
Strength. In a fight the Rage lasts as the book has it: a turn in which they
attack an enemy keeps it up, a turn in which they do not takes their Bonus
Action for it, and with that spent the Rage ends. It ends when they are
knocked out, no spell is cast in it, and a spell they were concentrating on
ends as it begins. A Fighter's Tactical Mind is offered the moment an
ability check of theirs fails, and a raging Barbarian's Primal Knowledge makes
a check with Strength when that is the better chance. What a feature leaves on its target in a
fight is kept and ended by the app: Stunned from a Monk's Stunning Strike
until the Monk's next turn begins, Poisoned from a Rogue's Cunning Strike
until the saving throw the app rolls as each of the target's turns ends
succeeds, Frightened and Incapacitated from Turn Undead until damage, and a
Paladin's Lay On Hands takes Poisoned off. What a spell leaves is kept the
same way for 39 spells: Hold Person's Paralyzed with its saving throw made
again as each turn ends, Sleep, Entangle, Hideous Laughter, Faerie Fire and
Guiding Bolt's Advantage, Shield and Shield of Faith in Armor Class, and the
d4 of Bless and Bane on attack rolls and saving throws, each for as many
creatures as the spell says. Slow and Haste are kept whole. Someone slowed
takes 2 off Dexterity saving throws, has an action or a Bonus Action on
their turn and not both, makes one attack with an Attack action, and fails
one time in four at a spell that needs gestures, which is spent all the
same. Someone hasted has 2 more Armor Class, Advantage on Dexterity saving
throws and one action more for an attack, a Dash or a Disengage, and loses
their next turn when the spell ends. A spell that lasts ten minutes or
longer is kept outside a fight too, and past the end of one: Mage Armor
makes an Armor Class of 13 and the Dexterity modifier for eight hours,
Barkskin one of 17 for an hour where it was lower, Longstrider adds its 10
feet and Shield of Faith its 2, and every attack rolls against the number
as it stands. A rest as long as its time, the story's clock where the
scenes tell the hour, or the end of its scene for a spell of an hour or
less ends it. Invisibility hides whoever it is cast on until they attack,
cast a spell or deal damage, and its caster's Concentration ends when the
last of them has shown themselves. Charm Person, Charm Monster and Animal
Friendship leave their charm until the caster, or someone on the caster's
side of a fight, damages whoever is charmed; the saving throw has
Advantage when that side is already fighting them. For as long as a charm
lasts the app refuses the charmed one's attacks on whoever charmed them,
and a spell or a feature of theirs that would harm that one, and in its
own turn for them it strikes at somebody else or at nobody. Nobody gets an
Opportunity Attack on someone Invisible. Sanctuary wards whoever it is cast
on for a minute of a fight: whoever aims an attack roll or a damaging spell
at them makes a Wisdom saving throw first, which the app rolls, and when it
fails the attack or the spell does nothing, is spent, and can go to
somebody else for nothing more. An area still reaches them, and their own
attack, spell or damage ends the ward. Mirror Image leaves three duplicates
for a minute of a fight: when an attack roll hits whoever has them the app
throws a d6 for each, and on a 3 or higher a duplicate is hit instead and
is destroyed, with nothing done to them. It does nothing against an
attacker who is Blinded or has Blindsight or Truesight. Command is cast
with one of the book's five words, chosen on the Cast screen. Whoever fails
the Wisdom saving throw has that word on them for their next turn, and the
app holds the turn to it: nothing else fits in it but a Reaction, and the
app does what the word says, a line for Halt and Drop, Prone for Grovel,
the run with the Dash action for Flee and the walk up to the caster for
Approach. Whoever they move away from gets an Opportunity Attack: an enemy
makes it at once, and you are offered yours before their turn passes. The
move goes through what is on its way: a flight takes them out of the webs
or the spikes they stand in, hurt for every 5 feet of spikes, and an
approach brings them into the spirits about whoever commanded them, with
the saving throw that asks. Ray
of Enfeeblement is kept whole as well. Whoever fails its saving throw rolls
every attack, check and saving throw made with Strength with Disadvantage
and takes a d8 off every damage roll, a weapon's, a spell's or a breath's,
down to 0 and no lower, with the saving throw made again as each of their
turns ends. Whoever succeeds has Disadvantage on their next attack roll
until the caster's next turn begins. Whoever Entangle or Ensnaring Strike
holds is offered the check that breaks it on the fight's screen, in their
own turn and for their action: Strength (Athletics) against the caster's
spell save DC, rolled by the app. With Ensnaring Strike somebody on their
side can make it for them, a success ends the spell, the vines' d6 is
dealt by the app as each of their turns begins, and a saving throw that
succeeds at the casting ends the spell at once. Entangle's plants are
Difficult Terrain while the spell is held: everybody it is cast around
stands in them, held or not, getting out costs 20 feet of movement, and
going in to strike somebody there costs 10. Nobody whose Speed is 0
walks up to strike: a blow by hand is for whoever is within their reach
already, and an enemy the app plays strikes that one, shoots or casts
when it can, and otherwise strains to break free. Web is kept as the
book has it. In a fight nobody makes its saving throw at the casting:
whoever it is cast around stands in the webs, and the app rolls the
Dexterity saving throw as each of their turns begins there. A failure
leaves them Restrained until their action and a Strength (Athletics)
check break them free. Getting out is a button on the fight's screen
and costs 20 feet of movement, since every foot in the webs costs 1
extra, with the Dash action where the feet do not reach and an
Opportunity Attack from whoever they walk away from. From inside,
nobody walks up to strike, and an enemy the app plays gets out by
itself when it can. Grease is kept the same way. Everybody it is cast
around makes its saving throw as the grease appears and stands in it
for its minute, and the app rolls the saving throw again as each of
their turns ends there: a failure leaves them Prone. Getting out costs
10 feet of movement. Whoever walks up to strike somebody in the webs
with a blow that reaches 5 feet goes into them: 10 feet of movement and
the saving throw at once. After a success the blow falls; a failure
holds them there with the blow still theirs to strike, with
Disadvantage. A weapon that reaches 10 feet, a shot, and any blow at
somebody in the grease strike from the edge. An enemy the app plays
goes for somebody outside the webs first. Moonbeam's beam stays while
its caster holds the spell. Everybody it comes down on makes the
Constitution saving throw for its damage and stands in the beam, and as
each of their turns ends there the app rolls the saving throw and the
damage again in one line, half on a success and never twice in one
turn. Getting out costs 5 feet of movement. On a later turn its caster
moves the beam from the fight's screen for a Magic action and no spell
slot: whoever it moves onto makes the saving throw, and whoever it left
stands in it no more. Spirit Guardians' spirits stay around their caster
and move with them. In a fight nobody makes the saving throw at the
casting: whoever it is cast around stands in the spirits with half
their Speed, and the app rolls the Wisdom saving throw and the 3d8 as
each of their turns ends there. An enemy who walks up to strike the
caster goes in for 15 feet and makes it at once, and so does an enemy
the caster walks up to, never twice in one turn. The caster's own side
is spared, and getting out costs 15 feet. Stinking Cloud asks its
Constitution saving throw only of whoever starts a turn in the cloud:
nobody makes it at the casting or on the way in. A failed one leaves
them Poisoned until that turn ends, and the turn holds no action and no
Bonus Action for them; their move is theirs still, and 20 feet of it
take them out. Ten rounds on the cloud is gone for everybody at once,
whenever they came into it. A stat block's Immunity to conditions is on
the sheet it fills, beside the damage types: 99 of the book's 336 have
one, a Skeleton and a Zombie to Poisoned and Exhaustion, an ooze to
being knocked Prone or Grappled. A spell, a cloud or a web, Topple, a
Grapple or a Shove and a monster's own grab leave nothing of it on them,
and the line says why: "Walter Brask cannot be Poisoned: Immunity." The
sheet's form has a tick box for each of the fifteen conditions, for a
creature of the world's own. Fog Cloud, the cloud of Stinking Cloud and
the Darkness spell are Heavily Obscured: nobody sees whoever stands in
one, and whoever stands in one sees nobody. An attack roll has
Disadvantage against a target its maker cannot see and Advantage against
one who cannot see its maker, which in fog are usually both and come to
one die, with each reason in the roll's line: "Sarah cannot see Walter
Brask in the fog: Disadvantage." Nobody makes an Opportunity Attack at
somebody they cannot see leave, an enemy who cannot see an archer does
not hinder their shot, and Uncanny Dodge and Cutting Words are not
offered against an attacker unseen. Blindsight sees there all the same,
and so do Truesight and a Warlock's Devil's Sight in the Darkness. Fog
Cloud and Darkness are cast around whoever is named, ask no saving
throw, and are left by 20 and by 15 feet of movement; a higher spell
slot makes the fog 20 feet wider for each level. A spell the book casts
at "a creature you can see" (Hold Person, Healing Word, Command, Bane,
Hex, Magic Missile and fifty more) is not cast at somebody its caster
cannot see: at whoever is Invisible, hidden or in fog to them, or by a
caster who is Blinded, unless Blindsight or Truesight sees them all the
same. Nothing is spent, and the refusal says why: "Hold Person is for
somebody its caster can see, and Sam Calloway cannot see Walter Brask in
the fog." A sheet also says what kind of creature somebody is, a
Humanoid, a Beast, an Undead and so on: a stat block brings its own,
anyone else is taken as a Humanoid, and "Kind of creature" on the
sheet's page says otherwise. A spell the book has for one kind only is
not cast at another, so Hold Person and Charm Person are refused at a
Skeleton and Animal Friendship at a person, with nothing spent. The
rules that turn on a kind go by the sheet as well: Turn Undead offers
and turns only who is an Undead, Divine Sense says who in the scene is
a Celestial, a Fiend or an Undead, a Construct makes Shatter's saving
throw with Disadvantage, and a Plant fails Blight's without a roll.
A spell the book casts as a blow lands (Divine Smite, Searing Smite,
Shining Smite, Ensnaring Strike) waits for that blow. It is refused
until its caster has just hit, with a Melee weapon or an Unarmed Strike
for the three smites and with any weapon for Ensnaring Strike; it goes
at the one who was hit and nobody else; and the app rolls what it adds
itself, twice the dice when the hit was a Critical Hit and, for Divine
Smite, a die more against a Fiend or an Undead by their sheet. Searing
Smite goes on burning in a fight: as each turn of whoever was hit
begins the app deals its 1d6 Fire damage and then rolls their
Constitution saving throw, and the first that succeeds ends the spell.
Sleet Storm is such an area too, and Difficult Terrain: a
Dexterity saving throw as each turn begins in it, and for whoever goes
in after somebody, or they fall Prone and the spell they are
concentrating on ends. Getting out takes 40 feet of movement. Spike
Growth asks no saving throw: whoever travels in it takes 2d4 Piercing
damage for every 5 feet, four times on the way out and three on the way
in after somebody, each 5 feet damage of its own, and the app's own
fighters stay off a way that could bring them down. Lesser Restoration
ends one condition on whoever it is cast on, Blinded, Deafened,
Paralyzed or Poisoned: what a line of the fight left on them goes, a
card of that name is taken off them, and with more than one of the
four on them the app asks which. Spare the Dying makes whoever lies
dying Stable: they make no more Death Saving Throws, and it is refused
at anybody who is not dying before the action is spent. Its range is
15 feet, and 30, 60 and 120 feet from levels 5, 11 and 17, which a map
holds it to. Revivify brings back with 1 Hit Point whoever died within
the last minute: in a fight no more than ten rounds ago, and outside
one in the scene that is on with no rest since. At anybody else it is
refused before the spell slot is spent, and the screens offer the dead
for it. Magic Weapon makes one nonmagical weapon a magic weapon for an
hour: the app adds 1 to that weapon's attack rolls and damage rolls, 2
with a level 3 to 5 spell slot and 3 with a higher one, asks which
weapon when its wielder has several, and ends the first when its
caster casts it again. The Help action is a choice of the fight's
screen: for the action it distracts one enemy within 5 feet, the next
attack roll against that enemy by somebody else on the helper's side
has Advantage, and it is over as the helper's next turn begins, used
or not. The Hide action is anybody's: the fight's screen offers it to
whoever stands behind three-quarters cover from every enemy, or in fog
or darkness that no enemy sees into. It takes the action and a
Dexterity (Stealth) check against 15, and whoever is hidden stays so
until they make an attack roll, cast a spell that is said aloud, or are
found: whoever they are hidden from can search for them with the action
and a Wisdom (Perception) check against the total they hid with.
Expeditious Retreat is the Dash action as it is cast, so that turn has
twice their Speed, and for as long as it is held a walk past their
Speed takes the Bonus Action and leaves the action. Running and
slipping away in one turn take an action each, or what a Rogue, a Monk
or Haste has in its place, told to the narrator as on a map. A spell
held for as long as it lasts, ten rounds for one of a minute, ends as
its caster's turn comes round, and the line says so. Goodberry leaves
ten berries with whoever cast it for 24 hours of the story: eating one
restores 1 Hit Point, from the Hit Points screen or, in a fight, with
"Eat a berry" for the Bonus Action of whoever eats it, so whoever is
down is fed none. Enhance Ability asks its ability with the casting,
and for as long as it is held every ability check with that ability is
rolled with Advantage by itself, Initiative among them with Dexterity
chosen; saving throws and attack rolls gain nothing. Aid gives up to
three creatures 5 more Hit Points and a Hit Point maximum 5 higher for
8 hours of the story, and 5 more of both for each spell slot level
above 2; cast again on the same one it is not added to itself. A card that a spell or a feature
ended comes back when that is taken back, with Undo or with "Take it
back", so the spell slot or the pool never comes back alone; "Put it
back" ends the card again. Protection from Poison, Protection
from Energy and Stoneskin give their Resistance by themselves: damage
of that type is halved for as long as the spell lasts, and Protection
from Poison ends a poisoning besides and gives Advantage on saving
throws against being Poisoned. Protection from Evil and Good is held
to the six kinds of creature the book names, Aberrations, Celestials,
Elementals, Fey, Fiends and Undead: their attack rolls against whoever
it is on have Disadvantage, nothing of theirs leaves that person
Charmed or Frightened, and a saving throw made again against what one
of them already left has Advantage. A Reaction that answers a hit is offered the
moment an enemy's attack lands, and the enemy's turn waits for it: Shield,
a Rogue's Uncanny Dodge, a Monk's Deflect Attacks, a Bard's Cutting Words,
and a Goliath's Stone's Endurance and Storm's Thunder. The same attack roll
is then judged again with the answer in it, so a hit that Shield turns into a
miss does no harm at all. A roll of one's own
that fails is offered what can still mend it, at that moment: a Bardic
Inspiration die held by whoever a Bard gave it to, a Fighter's Tactical Mind
and Indomitable, a Lore Bard's Peerless Skill and a Monk's Disciplined
Survivor. The roll itself is made again with the die added or the saving
throw thrown anew, so a miss that becomes a hit deals its damage and a saving
throw that holds leaves nothing behind; the narrator waits for the choice,
and in a fight so does the next enemy. The spells a character of the first
levels casts most are played by the app as well: Magic Missile's darts
strike with no roll, Scorching Ray rolls for each of its rays and Eldritch
Blast for each of its beams, shared out among the creatures named, and a
Warlock's Agonizing Blast adds to each beam. A Hex or a Hunter's Mark is
cast on one creature, and the app adds its damage to every hit against that
creature by itself, gives a Hex's Disadvantage on checks, and moves either
to a new creature once the first is down. Guidance adds its d4 to checks
with the skill chosen, Resistance takes its d4 off damage of the type
chosen, Heroism and False Life give their Temporary Hit Points, Divine
Favor adds to hits with a weapon, Shillelagh has a Club or Quarterstaff
strike with the spellcasting ability for a bigger die, and True Strike is a
tick beside an attack. A Sorcerer's Metamagic is asked for with the
casting, a tick for each option they chose, and the app spends the Sorcery
Points and does what the option says: a quickened spell takes the Bonus
Action and keeps any other spell of level 1 or higher out of that turn, a
twinned one reaches one creature more, Careful Spell lets those named
succeed without a roll and take nothing, Heightened Spell gives one target
Disadvantage on every saving throw against it, Transmuted Spell deals
another type of damage, Empowered Spell rolls the low damage dice again and
costs nothing when none is low, Extended Spell gives Advantage on keeping
Concentration, and Seeking Spell is offered when a spell's attack roll
misses. A Druid's Wild Shape is played with the Beast's own numbers. The
forms they know are chosen on the sheet, four of Challenge Rating 1/4 or
lower at level 2 and more as the book's table gives them, and until one is
chosen they know the Rat, the Riding Horse, the Spider and the Wolf. Under
"Features" they take one, and for as long as it lasts the app plays the
Beast's stat block: its Strength, Dexterity and Constitution, its Armor
Class and Speed, and its attacks in place of their own, with their own Hit
Points, their other three scores and their class features kept, and nothing
of what their species gives. No spell is
cast in the form before level 18, and "Cast" says so before it is pressed;
a spell cast before goes on, and Concentration is kept with the Beast's
Constitution. The form ends after half their Druid level in hours, counted
by the story's clock and by a Short Rest as an hour, at 0 Hit Points, with
a Long Rest, or when they leave it. A Wizard's spellbook is on their sheet:
six level 1 spells at first and two more with each level, chosen in the
steps before the prepared spells, which are offered from the book alone. A
spell of the book with the Ritual tag is listed on "Cast" without being
prepared and is cast as a Ritual, and from level 5 Memorize Spell under
"Features" swaps one prepared spell for another of the book once after each
Short Rest. Once a sheet is saved, the spells chosen for the class change
only when the rule book lets them: a Cleric, a Druid and a Wizard change
the spells they have prepared after a Long Rest, a Paladin and a Ranger
replace one after a Long Rest, and a Bard, a Sorcerer and a Warlock replace
one when they gain a level. A cantrip is replaced one at a time with a new
level, a Wizard's after a Long Rest. The sheet says which it is and holds
"Take off" until then, the questions of a new level let one be unticked
where the level allows it, and a save that changes more is refused with the
reason. A place that is still open is filled at any time, and someone made
anew from a class starts free. The class's other choices are held the same
way: a Fighter's Fighting Style, a Metamagic option, an Eldritch
Invocation, an arcanum spell and a spell of Magical Discoveries are
replaced one at a time when they gain a level; a known form of Wild Shape
and a spell of Spell Mastery one after a Long Rest; a Land Druid's land
after a Long Rest and Hunter's Prey and Defensive Tactics after a Short or
a Long Rest; and a choice the rule book gives no way to change, such as a
Divine Order or a Paladin's Fighting Style, stays as chosen. The questions
of a new level say under each what can change and keep the rest ticked,
and a save that changes more is refused with the reason. Between levels the
same questions are on the sheet under "Choices of the class": a place that
is still open is filled there at any time, and a choice a rest lets change
is changed there once the rest is finished, with what it puts on the sheet
(a land's spells) following it. A Warlock's pacts are questions of the
same kind. Pact of the Blade asks which Simple or Martial Melee weapon is
the pact weapon and whether it deals its own damage type or Necrotic,
Psychic or Radiant: the app writes its attack with their Proficiency Bonus
and with Charisma where that is the better score, only that weapon is
struck with Charisma or has Thirsting Blade's second attack, and both
answers change at any time. Pact of the Tome asks for the three cantrips
and the two level 1 rituals of the Book of Shadows, from any class's list:
they are always prepared, and are chosen again after a Short or a Long
Rest. Eldritch Mind's Advantage is given to the saving throw the app rolls
to keep Concentration. From level 5 Eldritch Smite is a tick beside an
attack with the pact weapon while a Pact Magic slot is left: on a hit the
app rolls 1d8 and one more for each level of the slot, spends the slot and
holds it to once a turn, and with a second tick a target that is Huge or
smaller is knocked down. Repelling Blast drives a Large or smaller
creature that its cantrip hits 10 feet back by itself. Find Familiar asks
which form the familiar takes when it is cast, from the forms the spell
names and every other Beast of Challenge Rating 0, and the app makes the
familiar a person of the scene with that form's stat block: on the
caster's side, with an Initiative and a turn of its own in a fight, never
attacking, one to a caster, and gone at 0 Hit Points until the spell is
cast again. Pact of the Chain casts it as a Magic action with no spell
slot and adds its special forms; a Druid's Wild Companion calls one for a
use of Wild Shape or a spell slot, gone after a Long Rest. A Chain
Warlock's familiar is the one that attacks: in their turn, in place of one
of their attacks and with its own Reaction, and with Investment of the
Chain Master for their Bonus Action instead, with Necrotic or Radiant
damage as a tick and their Reaction offered to give it Resistance when it
is hit. From level 9 Lifedrinker is two ticks beside an attack with the
pact weapon: 1d6 more Necrotic, Psychic or Radiant damage once a turn, and
a Hit Point Die spent on the same hit to heal. Gift of the Protectors is
under Features, where a name is written on the page of the Book of Shadows
or erased from it: the blow that would bring someone on the page to 0 Hit
Points leaves them at 1, once before the Warlock's Long Rest. What a class
keeps off someone is kept off them: a Berserker of level 6 cannot be
Charmed or Frightened while they rage, and entering the Rage ends either;
a Land Druid of level 10 cannot be Poisoned; a Paladin of level 10 cannot
be Frightened, nor Charmed with the Oath of Devotion, while their aura is
up. Such a card is not given them, a spell or a feature in a fight does
not leave it on them, and one they carry all the same counts for no roll
and is not told to the narrator. A Monk of level 10 ends Charmed,
Frightened or Poisoned on themself as each of their turns ends. A
Paladin's aura reaches their allies: under Features the player ticks who
stands in it, and from then on the app adds the Paladin's Charisma
modifier to every saving throw it rolls for them, a Death Saving Throw
among them, and their fear (and a charm, with the Oath of Devotion) does
not count while they stand there. A Barbarian's Brutal Strike has its
effects as ticks beside the attack, and the app carries out the one that
is ticked: a Forceful Blow pushes the target away from everyone (and one
more tick has the Barbarian follow, with no Opportunity Attack), a
Hamstring Blow takes 15 feet off their Speed, a Staggering Blow has their
next saving throw rolled with Disadvantage and keeps their Opportunity
Attacks off, and a Sundering Blow adds 5 to the next attack roll somebody
else makes against them. From level 7, entering a Rage adds half their
Speed to how far they can move that turn. A Bard's Countercharm, from
level 7, is offered the moment a saving throw against a charm or a fright
fails, their own or somebody else's: it takes the Bard's Reaction, and the
saving throw is made again with Advantage. A Berserker's Intimidating
Presence and a Paladin's Abjure Foes leave Frightened on whoever fails,
and a Ranger's Nature's Veil leaves them Invisible, for as long as the
book says: in a fight the app keeps it, rolls the saving throw again as a
turn ends where the book has one, and ends it. Someone Abjure Foes
frightened can only move, take an action or take a Bonus Action on their
turn: once one of the three is had the app refuses the other two and says
why, and it plays an enemy's turn the same way. A feature
that a
fight's turn plays (Extra Attack, Action Surge, the Unarmed Strike of
Martial Arts, Fast Hands) is marked "In a fight's turn" on the sheet. A
sheet keeps the
armour and Shield someone wears, and the app counts what they cost: armour
whose line in the table says so gives Disadvantage on Dexterity (Stealth)
checks, armour worn without training gives Disadvantage on every roll made
with Strength or Dexterity and lets no spell be cast, armour too heavy for
their Strength takes 10 feet off their Speed, and no Rage is entered in
Heavy armor. A Sorcerer's Innate Sorcery raises their spell save DC and gives
Advantage on their spell attacks; a Life Cleric's healing spells restore
more; a spell a class may cast without a spell slot (a Paladin's Divine
Smite, a Ranger's Hunter's Mark) is counted for that.

This is built for all twenty levels of all twelve classes and the one
subclass the rule book prints for each. The later levels bring more of the
same: a Fighter's Indomitable makes a failed saving throw again with their
level added, offered at the saving throw itself, a Barbarian's Relentless Rage is used at 0 Hit Points, a Cleric's
Divine Intervention and a Wizard's Signature Spells give a spell slot to cast
with, a Monk's Superior Defense and a Fiend Warlock's chosen damage type
halve what they take. An attack gains ticks for a Brutal Strike, the later
Cunning Strike effects, Radiant Strikes, and a Divine or
Primal Strike of a damage type you choose. A spell gains an Evoker's
Overchannel as a tick on "Cast", and a Life Cleric's, an Evoker's and a
Draconic Sorcerer's extra healing and damage are added by the app. The steps
ask what those levels choose: Blessed Strikes, Elemental Fury, a Hunter's
Defensive Tactics, a Draconic Sorcerer's damage type, a Lore Bard's two
spells from other lists, a Warlock's Mystic Arcanum, a Wizard's Spell Mastery
and Signature Spells. What still waits on you at the table is said on the
sheet beside each feature.

A character gains experience and goes up in level. While you play,
"Experience" under the line you write on adds Experience Points to the
person you play: for a job done (an easy job, a job or a hard job, counted as
one fight of the book's budget for their level), for opponents who are down
(each worth the XP of their Challenge Rating, once, shared with those who
fought beside you), or a number you type. With enough for the next level by
the book's table, "Go up to level N" on their sheet asks only what the new
level leaves to choose and lists every change before it makes one. It is
laid over the sheet as it stands, so whatever you changed by hand stays
changed, and nothing is saved until Save. Experience is kept on the sheet
and the narrator is told nothing of it.

Save never loses a class without a word. A class chosen on a sheet, the
answers of the pages and a level being gone up to are not in the sheet's
boxes until their own button is pressed, so Save presses it first and then
saves, and a line above Save says beforehand what it will do. When that
button would be refused (a choice against the book, a level that is no
number), Save keeps nothing and says why.

A sheet's spells are chosen by hand from a list. Under "Change the numbers
by hand", "Choose spells" opens every spell of the rule book on a page of
its own: by spell level, each with what it is and what the book says it
does, and all of its words one press away. Part of a name finds a spell, and
the list narrows to one level or one class's own. A spell too high for them
is shown and cannot be chosen: with a spell slot that means a level they
have no slot of, and at will or by the day a level no caster of their level
casts.

The narrator is told what each person is, in one line of words: their class
and level, their subclass, species and background, what they are armed
with, the armour they wear (or set out in, where the sheet does not say),
and a caster's spells. It is told so that
it writes a Fighter as a Fighter and hands nobody a spell they do not have.
It is told no number of the sheet but the level, and is told never to write
that number or a word of the game. Only the stand-in narrator has been
asked with it so far.

A world can have subclasses of its own beside the one the rule book prints for
each class. On the world's **Rule book** page, "Bring in files" reads them from
files, one subclass to a file and several at once, and each can be saved as a
file again. From level 3 they are offered where a character is made, goes up a
level or has a sheet, and in a world played the Full way the app plays what
they do: what is counted and spent, dice on a hit or a check, saving throws,
Reactions. A file is numbers and words and nothing in it is ever run.

A world can have backgrounds of its own beside the four the rule book prints,
brought in and saved as files in the same way. They are offered wherever a
character is made, with the feat each one gives: one of the rule book's, or one
the file writes out, which the app plays as it plays a subclass. The app ships
none.

A world can have species of its own beside the rule book's nine. On the
world's Homebrew page, "Species of this world" gives each a name, your own
words, and one of the book's species to play as for the rules, or none. They
are offered wherever a character is made. The app ships none.

**Its test.** `npm run book-test` plays a scripted story of 24 turns in a
world played by the rule book. Eleven of the things the player does are
uncertain attempts, where the narrator is meant to stop and ask for a roll;
ten are plain, where it is meant to ask for nothing; three are rolls the
player makes first. The test decides beforehand how each roll comes out, half
of them failing, and fixes the die to match. Code counts when the narrator
asked and whether anything of the dice was left in the story. The judges read
whether it had left the attempt undecided when it asked, whether the roll it
asked for suits the moment, and whether the reply after each roll wrote the
outcome the dice gave. About 35 requests for a reply and at most 100 short
ones for the marking; the note-taker is left out. Add `-- --stand-in` for a
free dry run. It works in `data/book-test`, so Cerberus can stay open.

That test was played once with a real AI, on 25 December 2026, and passed.
The narrator stopped and asked for a roll on 10 of the 11 uncertain attempts
and on none of the 10 plain moments, all 13 rolls that were made were written
as the dice gave them, nothing of the dice was left in the story, and the
four judges gave the same mark on everything they read. That is one story
with one narrator, not proof that it always goes so. Tools and a sheet
started from a class were not part of that run and have been played with the
scripted stand-in only.

**One sentence, with and without.** The narrator's rules say of every roll
that "On a twenty-sided die 10 is ordinary, 15 is good, 5 is poor", while the
rule book says only that a roll succeeded or failed. `npm run dice-test` finds
out whether that sentence is worth keeping in a world played by the rule book.
It plays the same story of 24 turns twice, once with the sentence in the rules
and once without it, and makes the dice go against it: success on a 4, failure
on a 16. The judges read whether each reply wrote the outcome the dice gave,
and the report puts the two side by side. About 70 requests for a reply and
about 110 short ones for the marking. `-- --stand-in` is a free dry run. It
works in `data/dice-test`, and your own rules are not changed. Played once
with a real narrator (25 December 2026, nine minutes), it made no difference:
all 13 rolls were written as the dice gave them with the sentence, and all 13
without it. That is one story each way, so a small sample, and the rules are
as they were.

**The fight test.** `npm run full-test` plays one fight in a world played the
Full way: twelve turns at a river ford, with two spells cast in the fight and
a Short Rest after it. The app does every roll and the script fixes every
die, so one of the player's side always falls and is brought round, and one
of the others always dies. Code counts whether every line the app reported
was in front of the narrator, and whether a word or a number of the game got
into the story. The judges read each reply for two things: whether it told
what the lines say happened, and whether it decided a blow, a wound, a death
or a healing that no line reports. That is 13 requests for a reply and at
most 48 short ones for the marking; the note-taker is left out. Add
`-- --stand-in` for a free dry run. It works in `data/full-test`, so Cerberus
can stay open.

That test was played once with a real AI too, on 25 December 2026, and
passed. The narrator told all twelve turns as the app had kept them, made up
no blow, wound, death or healing of its own, and let no word or number of
the game into the story; all 21 lines the app reported were in front of it.
The four judges were split on nothing. One fight with one narrator is not
proof that it always goes so, and the rest of Full has met the scripted
stand-in only.

`docs/rulebook.md` says why each part is built the way it is, and
`docs/rulebook-check.md` what a second reading of Full against the book found.

Look something up without starting the app:

```
npm run rulebook -- fireball
npm run rulebook -- --kind creature dragon
```

The running app answers the same questions at `/api/rulebook/search?q=fireball`.

This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

That licence covers the files in `rulebooks/srd-5.2.1` only. How they were made
from the publisher's PDF, and how it was checked that nothing was lost, is in
that folder's own README.

## Working on the code

```
npm install          fetch the packages
npm run dev          the server and the screen together, both reloading as you edit
npm run typecheck    check the types
npm test             the unit tests
npm run build        build what start.bat runs
npm run test:e2e     the browser tests (needs a build first)
npm run check        all of the above, in order
npm run app          open Cerberus as one window (what Cerberus.bat runs)
node scripts/setup-check.mjs   what this PC lacks for Cerberus, if anything
npm run test:app     the tests of the app window (needs a build first, and a screen: on Linux, put xvfb-run -a in front)
npm run dist         make the installed app into the release folder (see One window)
npm run theme-pictures -- <folder>   a picture of every theme, from the real app (see Themes)
npm run memory-test  the long memory test, with the AI from Settings (see Memory)
npm run meaning-test search by meaning scored against finished memory-test runs, with no AI (see Memory)
npm run knife        give someone a Knife from a file, sealed; prints numbers only (see src/server/tools/knife.ts)
npm run liar-test    the liar test, with the AI from Settings (see People with rules)
npm run knife-test   the Knife test, the same way
npm run heads-test   the heads test: material against a blank page (see The two heads)
npm run blind-replay one scene told twice, heads awake and asleep, to choose between
npm run evil-trial   one story told twice, with a different AI behind Evil each time (see The two heads)
npm run world-test   two stories in one world with planted events, and ten blind pairs (see A world that moves)
npm run tracker-test the scene tracker read against a story with a known answer sheet (see The scene tracker)
npm run tracker-live the scene tracker read against a story the narrator writes as it goes, marked by the judges
npm run playthrough  the same story begun many times, plain against Cerberus
npm run book-test    the rule book test: when the narrator asks for a roll, and what it writes from one (see The rule book)
npm run dice-test    the rule book's story twice, with and without one sentence about dice in the narrator's rules (see The rule book)
npm run force-test   the forced rolls test: 13 short turns, counting which uncertain moments the narrator had rolled by itself, and whether it called with the tool or a line
npm run sibyl-test   Sibyl asked for eight things: a lorebook, a change, a read-through, a planted secret, something she can't do, an inn and its keeper, someone out of a story, a delete; then everything taken back. With `-- --settings`: twenty plain requests about settings instead
npm run pick-test    the same close calls in a fight given to different companions: whether the AI picks by who they are, and how long it takes
npm run dungeon-test a walk through the crypt: how the party sounds, and whether the narrator keeps to the map (decision Du1)
npm run place-test   a short story that comes to a crypt and a cave: whether the narrator brings the party to a dungeon when it should and not when it should not, and what the AI makes of the rooms (decisions Du15 to Du17)
npm run inside-test  a small made-up world whose places have a known answer: whether the AI finds the hall, the city and the region each one is in. With `-- --world <backup file>`, a world of your own too, in a copy (decisions We12 to We15)
npm run newplaces-test  five written replies whose new places have a known answer, and four turns the narrator writes: which places are kept, what they are inside and who belongs there (decisions We17 to We20)
npm run full-test    the rule book's fight test: whether the narrator tells the fight the app kept, and adds no blow of its own (see The rule book)
npm run talk-test    one scene three ways, counting how long the sentences are that people speak (decisions Ta1 and Ta2)
npm run faces-test   one scene among strangers two ways, counting who speaks inside the narration instead of in a row of their own (decision Sp1)
npm run reply-test   one scene at two lengths, counting the words of each reply and the openings that were cut (decisions Le1 and Ec1)
npm run bargain-test Evil's bargain: does it know a loss from a threat, who pays, and does the story show both halves (see The two heads)
npm run scenes       the five test scenes, set beside the run before (see The test scenes)
npm run healing-test a short scene of four lines after a fight: is what is healed in the story really cast (see The rule book)
npm run word-test    the test of Reputation: who acts as if they had heard what your character did (see Reputation)
npm run ideas-test   ideas for what to do next, asked for before every line of a short story: are the three really different, and does each keep to what your own character says, does or tries
npm run lore-test    the lorebook test: whether the narrator uses an entry, lets the story win over the book, and keeps what nobody present knows (see Lorebooks)
```

While developing, the screen is at <http://localhost:5173> and talks to the
server on 42070.

| Folder | What is in it |
| --- | --- |
| `src/server` | Saving, the AI connections, the narrator's prompt, memory, and everything that can be done to a reply |
| `src/web` | The screens |
| `src/shared` | The shapes both sides agree on |
| `src/desktop` | The app window: what opens, what it starts and stops, and what it does when you close it |
| `tests/unit` | Tests of the server, run against fake AI services |
| `tests/e2e` | Tests that drive the real screens in a browser, with the stand-in narrating |
| `tests/app` | Tests that open the real app window, close it, and look at what is left running |
| `tests/fixtures` | The scripted stories the tests play |
| `docs/decisions.md` | Why it is built the way it is |

Settings you can pass when starting, as environment variables:

| Name | What it does | Default |
| --- | --- | --- |
| `CERBERUS_PORT` | The port it answers on | `42070` |
| `CERBERUS_OUTSIDE_PORT` | The port of the door for other devices, which the tunnel points at | `42071` |
| `CERBERUS_CLOUDFLARED` | The one place Cloudflare's tunnel program is, or is to be kept once fetched. Nowhere else is looked at | not set |
| `CERBERUS_CLOUDFLARED_RELEASES` | Where the newest release of the tunnel program is asked for. For tests, which put a pretend releases page here | GitHub's answer for `cloudflare/cloudflared` |
| `CERBERUS_DATA` | Where it saves | `data`, next to this file. For an installed Cerberus, `%APPDATA%\Cerberus` |
| `CERBERUS_NO_OPEN` | Set to anything to leave the browser alone | not set |
| `CERBERUS_WHEN_PACKAGES` | What the app window does when an update needs new packages, instead of asking: `fetch` them, or open the `old` version | not set, so it asks |
| `CERBERUS_UPDATE_ROOT` | The folder the Update button works on, instead of the code Cerberus runs from. The tests use it | not set |
| `CERBERUS_NO_UPDATE` | Set to `1` to stop the app window rebuilding itself when the code is newer than the build. The tests use it | not set |
| `CERBERUS_HEADS` | Set to `off` to start a fresh install with the two heads asleep. The tests use it | not set |
| `CERBERUS_JUDGES` | The models that mark the tests, separated by commas (see How the tests are marked) | the four named there |
| `CERBERUS_SETTINGS_FROM` | For a test run from a second copy of the code: the data folder of the copy the app runs from, whose AI settings the test borrows | not set |

### Adding a screen, or changing one

Before a screen is done, leave it half-way: type something and press Esc, press
Back on a phone, and press the button beside the one you meant. A dialog built
from `Modal` handles the first two by itself. A form on a page calls
`useUnsaved`, and a button that takes something away for good is a `TakeAway`
(decision O13).

No screen names a colour, a typeface, a size of letter or a weight of line of
its own. Every one of those is a name in `:root` at the top of
`src/web/styles.css`, and a theme is nothing but a value for each name. A
screen that writes `#000` or `font-size: 17px` will look wrong in ten themes
out of eleven. A unit test fails if the stylesheet names a colour anywhere
but in those starting values.

| For | Use |
| --- | --- |
| The page itself | `--ground` |
| Words, strongest to faintest | `--now`, `--k1`, `--k2`, `--k3`, `--k4`, `--floor` |
| A hairline between rows; the stronger line under a box you fill in | `--hair`, `--edge` |
| What Evil did, what Chaos did; the same once paled | `--evil`, `--chaos`, `--evil-then`, `--chaos-then` |
| The slab that crosses the screen between pages | `--wipe` |
| The typeface of words, and of headings | `--type`, `--type-head` |
| Sizes: words, the story's words, small words, headings, the list of pages, a speaker's name | `--size`, `--size-story`, `--small`, `--size-head`, `--size-index`, `--size-name` |
| Height of a line: everywhere, and in the story | `--lead`, `--lead-story` |
| Weights: ordinary, strong, headings, your own line | `--weight`, `--strong`, `--weight-head`, `--weight-you` |
| Room between letters; headings' letters, their width and their case | `--track`, `--track-head`, `--stretch-head`, `--case-head` |
| Width of the column; room between parts of a page; above and below a row; between paragraphs | `--column`, `--gap`, `--row`, `--para` |
| How thick a line is, and the line under a word | `--rule`, `--underline` |
| Text shown exactly as typed: a prompt being edited, a file's name. The same in every theme | `--type-code`, `--size-code` |
| A face beside what someone says | `--face-w`, `--face-h`, `--face-w-s`, `--face-h-s`, `--face-ratio`, `--face-round`, `--face-filter`, `--gutter` |
| The block that waits where you write, and the mark beside it | `--caret-w`, `--caret-h`, `--caret-clip`, `--mark` |

Colour still means one thing. `--evil` and `--chaos` are for what a head did
and for nothing else; a warning, a link or a button is a grey.

So that a new screen sits with the rest:

- A page's name says what is on it, and no two pages of one list have nearly
  the same name.
- A list of pages comes in groups, with a gap between one group and the next
  (`words` of `Frame` in `src/web/App.tsx` is a list of groups).
- A new setting is a line in `src/web/screens/settingsOrder.ts`, inside the
  section it belongs to, and in `Settings.tsx`, at the same place inside that
  section's `<SectionPage>`: a `<SwitchRow part="<id>">` for a switch, a
  `<Row part="<id>">` for anything else that fits a row, a `<Block part="<id>">`
  for a list or a form. A unit test fails if the list and the page differ.
  A link that sends someone to Settings names the part:
  `href.settings("voices")`, or the story's own Settings address with
  `/voices` after it.
- On a row of a list, the words that act on the row (Change, Open, Delete)
  stand at its right, however long the row's own words are.
- Something that cannot be got back "goes for good". The words on a screen
  are plain letters: a unit test fails on the ornamental alphabets, which a
  phone may show as empty boxes and a screen reader cannot say.
- Look at it at 1180 and at 390 wide, in Black and in at least one light
  theme, before calling it done.

What a theme is, the limits of each number and the checks on its colours are
in `src/shared/themes.ts`; the eleven that ship are in
`src/shared/theme-list.ts`. A theme reaches a page only through `themeVars`
there, which builds every value from a checked colour, a number or a name
from a fixed list.
- Comfort (Settings) lays its own values over a theme's names, so a screen
  that keeps to the names needs nothing more. Three things it cannot do for
  a screen. A size that is not one of the theme's names is multiplied by
  `--text-scale`. Something new that moves is named in both lists that still
  it, in `src/web/styles.css` under "less motion" (a unit test fails if the
  two lists differ). And every page has one `<h1>`: with "Find my way" on,
  that is what the keyboard is taken to and what the window is named after.

### Typefaces

Eleven typefaces come with Cerberus, each under the SIL Open Font License
1.1: [Instrument Sans](https://github.com/Instrument/instrument-sans),
[Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next),
[Archivo](https://github.com/Omnibus-Type/Archivo),
[Sofia Sans Condensed](https://github.com/lettersoup/Sofia-Sans),
[Newsreader](https://github.com/productiontype/Newsreader),
[Literata](https://github.com/googlefonts/literata),
[EB Garamond](https://github.com/octaviopardo/EBGaramond12),
[Bitter](https://github.com/solmatas/BitterPro),
[JetBrains Mono](https://github.com/JetBrains/JetBrainsMono),
[Courier Prime](https://github.com/quoteunquoteapps/CourierPrime) and
[Grenze Gotisch](https://github.com/Omnibus-Type/Grenze-Gotisch). They are
fetched with the other packages (the `@fontsource` ones in `package.json`)
and built into the app, so nothing is fetched from a font service while you
play, and a browser loads only the ones the theme on screen is drawn in. Each
one's licence is in its package under `node_modules/@fontsource-variable/` or
`node_modules/@fontsource/` once the packages are fetched. To add one: its
package, a line in `src/web/faces.ts`, and a line in `FACES` in
`src/shared/themes.ts`.
