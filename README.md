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
| 1 | The play screen: a narrator you can talk to, with scenes, cast, dice, other versions of a reply, editing and undo | Built, waiting to be tried with a real AI |
| 2 | Memory you can read and fix | Not started |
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

## Where your stories are

Everything is saved in the `data` folder next to this file, on this PC only:

- `data/app.db` holds the settings and the AI connections, including any keys.
- `data/worlds/` holds one file per world, with every story in it.

Copy the folder to back it up. It is never added to the repository. An API key
is kept in `app.db` and is never shown again after you save it. Only its last
few characters are, so you can tell keys apart.

Cerberus answers only on this PC. Nothing else on the network can reach it yet.

## Working on the code

```
npm install          fetch the packages
npm run dev          the server and the screen together, both reloading as you edit
npm run typecheck    check the types
npm test             the unit tests
npm run build        build what start.bat runs
npm run test:e2e     the browser tests (needs a build first)
npm run check        all of the above, in order
```

While developing, the screen is at <http://localhost:5173> and talks to the
server on 42070.

| Folder | What is in it |
| --- | --- |
| `src/server` | Saving, the AI connections, the narrator's prompt, and everything that can be done to a reply |
| `src/web` | The screens |
| `src/shared` | The shapes both sides agree on |
| `tests/unit` | Tests of the server, run against fake AI services |
| `tests/e2e` | Tests that drive the real screens in a browser, with the stand-in narrating |
| `docs/decisions.md` | Why it is built the way it is |

Settings you can pass when starting, as environment variables:

| Name | What it does | Default |
| --- | --- | --- |
| `CERBERUS_PORT` | The port it answers on | `42070` |
| `CERBERUS_DATA` | Where it saves | `data`, next to this file |
| `CERBERUS_NO_OPEN` | Set to anything to leave the browser alone | not set |
