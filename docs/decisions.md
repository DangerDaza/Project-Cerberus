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
screen is React, built with Vite. Saving is SQLite. Tests are Vitest for the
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
Order: the narrator's rules, the world, the cast, the story so far, and last a
short block that applies to this reply only (who is present, how long to write,
your private note). Only the last block changes between replies, so everything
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

## Assumed, not yet confirmed by the owner

- All code here is written fresh. Nothing is copied from SillyTavern or from
  the Dooms Enhancement Suite. No licence has been chosen, so all rights are
  reserved for now.
- "Cerberus" is a working title.

## Not built yet, on purpose

- Deleting a world, a story or a person from the screen.
- A light theme.
- Importing or exporting worlds and characters.
