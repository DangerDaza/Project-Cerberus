# Cerberus

*Working title. An early build. No licence has been chosen yet, so all rights are reserved for now.*

Cerberus is a place to play stories inside a world that keeps moving. One
narrator plays everyone except you. Two more heads, Evil and Chaos, will sit on
the narrator's shoulders and change how events go, so the same beats stop
repeating. Stories in the same world will affect each other.

## Where the build is

Version 1 is built in six steps. Each one is finished and tested before the next.

| Step | What it adds | State |
| --- | --- | --- |
| 1 | The play screen: a narrator you can talk to, with scenes, cast, dice, other versions of a reply, editing and undo | Built. Starts on Windows and reaches a real AI |
| 2 | Memory you can read and fix | Built. Played three times with a real AI. The third run passed its own test: 50 of 50 answers marked right, three of them right for a story that had moved on, no death or date contradicted |
| 3 | Conditions, phases, rules for liars, rumours, Insight, and one slow-burn Knife | Not started |
| 4 | Evil and Chaos | Not started |
| 5 | World rings, approval of big changes, and a simulated second story | Not started |
| 6 | Reaching it from outside the house, with a login | Not started |

## Start it

You need [Node.js](https://nodejs.org) 22.13 or newer. The LTS version on that page is new enough.

**Windows:** double-click `start.bat`.

**Anything else:** `node scripts/start.mjs`

The first start takes about a minute, because it fetches the packages the app
is built from and builds it. After that it takes a few seconds. Your browser
opens at <http://localhost:42070>. To stop Cerberus, close its window or press
Ctrl+C in it.

After you update the code, start it the same way. It notices the change and
rebuilds by itself.

## Connect an AI

The first screen asks which AI should narrate. You can change it later in Settings.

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

## Memory

After every reply, a note-taker writes down what the reply established: one
sentence per fact, who it is about, who knows it, when it became true in the
story, and the words it came from. A note whose words are not really in the
message is thrown out. The notes for the reply you are looking at are in the
side panel, under "Remembered".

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

**The long memory test.** `memory-test.bat` (or `npm run memory-test`) plays a
scripted story of 89 turns with the AI you have set up. It plants 50 facts,
asks about each one later, has the AI mark the answers against the fact and
against what the story's own notes say happened to it since, and prints the score. It makes about
240 requests and takes twenty minutes or more. `npm run memory-test -- --stand-in`
is a free dry run with no AI, and `npm run memory-test -- --replay` goes back
over the last real run, also free, to see what today's code would remember.

## Where your stories are

Everything is saved in the `data` folder next to this file, on this PC only:

- `data/app.db` holds the settings and the AI connections, including any keys.
- `data/worlds/` holds one file per world, with every story in it.

Copy the folder to back it up, or use "Save a backup" on a world's page to get
that one world as a single file. "Restore a backup" on the Worlds page adds
such a file back as a new world. The folder is never added to the repository.
An API key is kept in `app.db` and is never shown again after you save it. Only
its last few characters are, so you can tell keys apart.

Cerberus answers only on this PC. Nothing else on the network can reach it yet.

## The rule book

Cerberus carries the System Reference Document 5.2.1, the 2024 tabletop rules
that anyone may use: every class, spell, creature, magic item and rule, all 364
pages, in `rulebooks/srd-5.2.1`. For now it is a book to look things up in. No
world plays by it unless that is turned on for the world, and that part is not
built yet (`docs/rulebook.md` says why and what comes next).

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
npm run memory-test  the long memory test, with the AI from Settings (see Memory)
```

While developing, the screen is at <http://localhost:5173> and talks to the
server on 42070.

| Folder | What is in it |
| --- | --- |
| `src/server` | Saving, the AI connections, the narrator's prompt, memory, and everything that can be done to a reply |
| `src/web` | The screens |
| `src/shared` | The shapes both sides agree on |
| `tests/unit` | Tests of the server, run against fake AI services |
| `tests/e2e` | Tests that drive the real screens in a browser, with the stand-in narrating |
| `tests/fixtures` | The scripted story used by the long memory test |
| `docs/decisions.md` | Why it is built the way it is |

Settings you can pass when starting, as environment variables:

| Name | What it does | Default |
| --- | --- | --- |
| `CERBERUS_PORT` | The port it answers on | `42070` |
| `CERBERUS_DATA` | Where it saves | `data`, next to this file |
| `CERBERUS_NO_OPEN` | Set to anything to leave the browser alone | not set |
