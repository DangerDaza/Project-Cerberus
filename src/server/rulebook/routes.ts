// The rule book's addresses.
//
// Reading the book. These only ever read: nothing here changes a world or a
// story, and no AI is asked anything.
//
//   GET /api/rulebook                 what the book is, its credit line and its chapters
//   GET /api/rulebook/search?q=...    look something up (kind= and limit= narrow it)
//   GET /api/rulebook/entries?kind=   every spell, creature, magic item ... of one kind
//   GET /api/rulebook/spells          every spell, each with the start of what the book says it does
//   GET /api/rulebook/entry?id=       one of them, with its text
//   GET /api/rulebook/section?id=     one heading of the book, with what is under it
//
// Playing by the book (src/server/rulebook/light.ts). A world starts with the
// switch off, and while it is off the two story addresses refuse.
//
//   GET    /api/worlds/:world/rulebook                 the switch and everyone's sheet
//   PUT    /api/worlds/:world/rulebook                 turn the switch: { mode, narratorAsks }
//   POST   /api/worlds/:world/rulebook/subclasses      brings subclass files in: { files: [{ name, text }] }
//   DELETE /api/worlds/:world/rulebook/subclasses/:id  takes one out of the world
//   POST   /api/worlds/:world/rulebook/backgrounds     brings background files in: { files: [{ name, text }] }
//   DELETE /api/worlds/:world/rulebook/backgrounds/:id takes one out of the world
//   POST   /api/worlds/:world/rulebook/feats           brings feat files in: { files: [{ name, text }] }
//   DELETE /api/worlds/:world/rulebook/feats/:id       takes one out of the world
//   POST   /api/worlds/:world/rulebook/grounds         keeps a map to fight on: { name, rows, begins }, with its id to draw over one
//   DELETE /api/worlds/:world/rulebook/grounds/:id     takes one out of the world
//   PUT    /api/worlds/:world/rulebook/species         the species this world made for itself: { species: [{ id, name, about, like, speed, traits }] }
//   PUT    /api/worlds/:world/people/:id/sheet         write a person's sheet
//   DELETE /api/worlds/:world/people/:id/sheet         take it away
//   GET    /api/worlds/:world/people/:id/goods         what a person carries: { things: [{ name, count }], copper }
//   PUT    /api/worlds/:world/people/:id/goods         write down everything they carry: { text }, one thing to a line
//   POST   /api/worlds/:world/stories/:story/goods     something changes hands in a story: { personId, gains, loses }
//   POST   /api/worlds/:world/stories/:story/goods/gather   after a fight, half of what someone shot in it comes back: { personId }
//   POST   /api/worlds/:world/stories/:story/goods/offers/:id   whether what the narrator says changed hands did: { yes }
//   POST   /api/worlds/:world/stories/:story/check     roll a check or a saving throw
//   POST   /api/worlds/:world/stories/:story/check/which   ask the AI which roll the story calls for; nothing is rolled
//   POST   /api/worlds/:world/stories/:story/check/asks/:id/skip   wave away a roll the narrator asked for
//
// Playing by the book the Full way (src/server/rulebook/full.ts). Refused
// unless the world's switch stands at "full".
//
//   POST   /api/worlds/:world/stories/:story/book/hp       damage, healing, a Death Saving Throw ...: { personId, action, amount, kind, crit, knockOut }
//   POST   /api/worlds/:world/stories/:story/book/cast     a spell is cast, rolled again, or let go: { personId, spell, slot, targets, ritual, plain, again, stop }
//   POST   /api/worlds/:world/stories/:story/book/attack/which   ask the AI which attack the story calls for; nothing is rolled
//   POST   /api/worlds/:world/stories/:story/book/cast/which     ask the AI which spell the story calls for; nothing is spent
//   POST   /api/worlds/:world/stories/:story/book/rest     a Short Rest or a Long Rest is taken: { kind, people: [{ personId, dice }] }
//   POST   /api/worlds/:world/stories/:story/book/opponents  people made from the book's stat blocks, brought into the scene and into a fight that is on: { list: [{ id, count }] }
//   POST   /api/worlds/:world/stories/:story/book/opponents/fill  one request to an AI: which stat blocks the latest of the story calls for, and how many. Brings nobody in.
//   POST   /api/worlds/:world/stories/:story/book/fight    a fight begins, the turn passes, the app plays a turn, someone joins or leaves, it ends: { do, fighters, fighter, personId }
//   POST   /api/worlds/:world/stories/:story/book/fight/called/:id   the fight the narrator called is begun, or let go: { yes }
//   POST   /api/worlds/:world/stories/:story/book/fight/walk         on a map, somebody of the player's walks to a square: { personId, to, dash, slips, blink }
//   POST   /api/worlds/:world/stories/:story/book/fight/back         the player's last move in a fight is taken back, with what the enemies did after it
//   POST   /api/worlds/:world/stories/:story/book/fight/talk         something is said to those beside you, and they answer: { text }
//   POST   /api/worlds/:world/stories/:story/book/fight/tell         the narrator is told what the player does, answers in short, and the app does what comes of it: { text }
//   POST   /api/worlds/:world/stories/:story/book/fight/finish       the fight is over, and is told in short: { outcome, words }
//   POST   /api/worlds/:world/stories/:story/experience    add to the Experience Points of the player's own character: { amount, why } or { fight: true, shared }
//   POST   /api/worlds/:world/stories/:story/book/attack   roll one attack: { personId, targetId, attack, how, close, longRange, crowded, cover, advantage, disadvantage, fearOutOfSight, onGrappler, knockOut }
//   POST   /api/worlds/:world/stories/:story/book/grab     somebody is grabbed or shoved in place of a blow, gets free, is let go, breaks free of a spell, walks out of a spell's area or takes the Help action against an enemy: { personId, targetId, does, by, source, dash }
//   POST   /api/worlds/:world/stories/:story/book/answer   a Reaction answers the hit that just landed in a fight, and the attack is made again with it: { answer, personId }
//   POST   /api/worlds/:world/stories/:story/book/mend     a roll of someone's that just failed is mended, and its line made again: { messageId, personId, how }

import type { Context, Hono } from "hono";
import type { RuleKind } from "../../shared/rulebook.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import { UserError, type Play } from "../play.ts";
import { RULE_KINDS, spellsListed, srd, type Rulebook } from "./library.ts";
import { answerHit } from "./answer.ts";
import { throwAgain } from "./inspire.ts";
import { mendRoll, mendTheirs } from "./mend.ts";
import { attackWith } from "./attack.ts";
import { castSpell } from "./cast.ts";
import { skipFightCall } from "./callfight.ts";
import { grab } from "./grapple.ts";
import { playAsking } from "./closecall.ts";
import { fightDo } from "./fight.ts";
import { walkTo } from "./board.ts";
import { finishFight, talkInFight } from "./fightask.ts";
import { tellInFight } from "./tell.ts";
import { fillOpponents } from "./filling.ts";
import { whichAttack, whichCast } from "./whichblow.ts";
import { whichRoll } from "./whichroll.ts";
import { answerGoods, changeGoods, gatherShots, goodsOf, setGoods } from "./goods.ts";
import { bringOpponents } from "./opponents.ts";
import { takeRest } from "./rest.ts";
import { useFeature } from "./uses.ts";
import { changeHitPoints, rollCheckNow } from "./full.ts";
import { mustRoll } from "./forced.ts";
import { clearSheet, setSetting, setSheet, skipAsk, worldView } from "./light.ts";
import { addExperience } from "./levels.ts";
import { setOwnSpecies } from "./species.ts";
import { importSpells, ownSpells, removeSpell } from "./ownspells.ts";
import { importBackgrounds, removeBackground } from "./backgrounds.ts";
import { importFeats, removeFeat } from "./ownfeats.ts";
import { keepGround, removeGround } from "./grounds.ts";
import { importSubclasses, removeSubclass } from "./subclasses.ts";

/** What the addresses for playing by the book need. Left out, only the reading addresses are added. */
export interface RulebookDeps {
  worlds: Worlds;
  play: Play;
  /** Where the AI connections are kept. Left out, nothing here can ask an AI, and the addresses that do are not added. */
  app?: AppDb;
  book?: () => Rulebook;
}

function kindOf(value: string | undefined, withSection: boolean): RuleKind | "section" | undefined {
  if (!value) return undefined;
  if (withSection && value === "section") return "section";
  const kind = RULE_KINDS.find((k) => k === value);
  if (!kind) throw new UserError(`"${value}" is not a kind of thing in the rule book. The kinds are: ${RULE_KINDS.join(", ")}.`);
  return kind;
}

export function addRulebookRoutes(hono: Hono, deps?: RulebookDeps): void {
  const book = deps?.book ?? srd;
  if (deps) addPlayRoutes(hono, deps, book);

  hono.get("/api/rulebook", (c) => c.json(book().info()));

  hono.get("/api/rulebook/search", (c) => {
    const q = c.req.query("q") ?? "";
    if (q.length > 200) throw new UserError("That is too long to look up.");
    const limit = Number(c.req.query("limit") ?? 20);
    if (!Number.isFinite(limit)) throw new UserError('"limit" should be a number.');
    return c.json(book().search(q, { kind: kindOf(c.req.query("kind"), true), limit }));
  });

  hono.get("/api/rulebook/entries", (c) => {
    const kind = kindOf(c.req.query("kind"), false);
    if (!kind || kind === "section") throw new UserError(`Say which kind: ${RULE_KINDS.join(", ")}.`);
    return c.json(book().ofKind(kind));
  });

  hono.get("/api/rulebook/spells", (c) => c.json(spellsListed(book())));

  hono.get("/api/rulebook/entry", (c) => {
    const view = book().entry(c.req.query("id") ?? "");
    if (!view) throw new UserError("The rule book has nothing by that name.", 404);
    return c.json(view);
  });

  hono.get("/api/rulebook/section", (c) => {
    const view = book().section(c.req.query("id") ?? "");
    if (!view) throw new UserError("The rule book has no such section.", 404);
    return c.json(view);
  });
}

function addPlayRoutes(hono: Hono, { app, worlds, play }: RulebookDeps, book: () => Rulebook): void {
  const world = (c: Context): WorldDb => {
    const w = worlds.get(c.req.param("world") ?? "");
    if (!w) throw new UserError("That world doesn't exist.", 404);
    return w;
  };
  const id = (c: Context, name: string): number => {
    const n = Number(c.req.param(name));
    if (!Number.isInteger(n) || n <= 0) throw new UserError("That address doesn't exist.", 404);
    return n;
  };
  const body = async (c: Context): Promise<Record<string, unknown>> => {
    try {
      const b: unknown = await c.req.json();
      if (b && typeof b === "object" && !Array.isArray(b)) return b as Record<string, unknown>;
    } catch {
      // fall through
    }
    throw new UserError("The request was not understood.");
  };
  /** A story that is there and that a screen may see. A sealed one is refused before this is reached. */
  const story = (c: Context, w: WorldDb): number => {
    const n = id(c, "story");
    if (!w.getStory(n)) throw new UserError("That story doesn't exist in this world.", 404);
    return n;
  };

  hono.get("/api/worlds/:world/rulebook", (c) => c.json(worldView(world(c))));

  hono.put("/api/worlds/:world/rulebook", async (c) => {
    const w = world(c);
    const b = await body(c);
    setSetting(w, { mode: b.mode, narratorAsks: b.narratorAsks, ownMayDie: b.ownMayDie, partyActs: b.partyActs, shotsFree: b.shotsFree, foesPlain: b.foesPlain, partyAsks: b.partyAsks });
    return c.json(worldView(w));
  });

  hono.put("/api/worlds/:world/rulebook/species", async (c) => {
    const w = world(c);
    setOwnSpecies(w, (await body(c)).species, book());
    return c.json(worldView(w));
  });

  hono.post("/api/worlds/:world/rulebook/subclasses", async (c) => {
    const w = world(c);
    const came = importSubclasses(w, (await body(c)).files, book());
    return c.json({ ...worldView(w), came });
  });

  hono.delete("/api/worlds/:world/rulebook/subclasses/:id", (c) => {
    const w = world(c);
    removeSubclass(w, c.req.param("id"));
    return c.json(worldView(w));
  });

  hono.post("/api/worlds/:world/rulebook/backgrounds", async (c) => {
    const w = world(c);
    const came = importBackgrounds(w, (await body(c)).files);
    return c.json({ ...worldView(w), came });
  });

  hono.delete("/api/worlds/:world/rulebook/backgrounds/:id", (c) => {
    const w = world(c);
    removeBackground(w, c.req.param("id"));
    return c.json(worldView(w));
  });

  hono.post("/api/worlds/:world/rulebook/feats", async (c) => {
    const w = world(c);
    const came = importFeats(w, (await body(c)).files);
    return c.json({ ...worldView(w), came });
  });

  hono.delete("/api/worlds/:world/rulebook/feats/:id", (c) => {
    const w = world(c);
    removeFeat(w, c.req.param("id"));
    return c.json(worldView(w));
  });

  hono.post("/api/worlds/:world/rulebook/spells", async (c) => {
    const w = world(c);
    const came = importSpells(w, (await body(c)).files);
    return c.json({ ...worldView(w), came });
  });

  hono.delete("/api/worlds/:world/rulebook/spells/:id", (c) => {
    const w = world(c);
    removeSpell(w, c.req.param("id"));
    return c.json(worldView(w));
  });

  // Only the world's own: what any page of the world needs to know a spell of its by name.
  hono.get("/api/worlds/:world/rulebook/spells", (c) => c.json(ownSpells(world(c))));

  hono.post("/api/worlds/:world/rulebook/grounds", async (c) => {
    const w = world(c);
    keepGround(w, await body(c));
    return c.json(worldView(w));
  });

  hono.delete("/api/worlds/:world/rulebook/grounds/:id", (c) => {
    const w = world(c);
    removeGround(w, c.req.param("id"));
    return c.json(worldView(w));
  });

  hono.put("/api/worlds/:world/people/:id/sheet", async (c) => {
    const w = world(c);
    setSheet(w, id(c, "id"), await body(c));
    return c.json(worldView(w));
  });

  hono.delete("/api/worlds/:world/people/:id/sheet", (c) => {
    const w = world(c);
    clearSheet(w, id(c, "id"));
    return c.json(worldView(w));
  });

  hono.get("/api/worlds/:world/people/:id/goods", (c) => c.json(goodsOf(world(c), id(c, "id"), book())));

  hono.put("/api/worlds/:world/people/:id/goods", async (c) => {
    const w = world(c);
    setGoods(w, id(c, "id"), (await body(c)).text);
    return c.json(goodsOf(w, id(c, "id"), book()));
  });

  const base = "/api/worlds/:world/stories/:story";

  hono.post(`${base}/check`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    rollCheckNow(w, s, await body(c), { writing: play.isWriting(w, s) });
    mendTheirs(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  // Experience is kept on the sheet, not in the story, so it can be added while the narrator writes and in Light as well.
  hono.post(`${base}/experience`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    addExperience(w, s, await body(c));
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/hp`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    changeHitPoints(w, s, await body(c), { writing: play.isWriting(w, s) });
    mendTheirs(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/attack`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    attackWith(w, s, await body(c), { writing: play.isWriting(w, s) });
    mendTheirs(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/grab`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    grab(w, s, await body(c), { writing: play.isWriting(w, s) });
    mendTheirs(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/answer`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    answerHit(w, s, await body(c), { writing: play.isWriting(w, s) });
    mendTheirs(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/cast`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    castSpell(w, s, await body(c), { writing: play.isWriting(w, s) });
    mendTheirs(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/inspire`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    throwAgain(w, s, await body(c), { writing: play.isWriting(w, s) });
    mendTheirs(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/mend`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    mendRoll(w, s, await body(c), { writing: play.isWriting(w, s) });
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/rest`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    takeRest(w, s, await body(c), { writing: play.isWriting(w, s) });
    mendTheirs(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/use`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    useFeature(w, s, await body(c), { writing: play.isWriting(w, s) });
    mendTheirs(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  // What people carry is kept in Light as well: it needs no Hit Points.
  hono.post(`${base}/goods`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    changeGoods(w, s, await body(c), { writing: play.isWriting(w, s) });
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/goods/gather`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    gatherShots(w, s, await body(c), { writing: play.isWriting(w, s) });
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/goods/offers/:id`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    answerGoods(w, s, id(c, "id"), (await body(c)).yes === true);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/fight`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    const b = await body(c);
    if (b.do === "play" && app) await playAsking(app, w, s, b, { writing: play.isWriting(w, s) });
    else fightDo(w, s, b, { writing: play.isWriting(w, s) });
    mendTheirs(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  // Somebody of the player's walks over the map a fight is on.
  hono.post(`${base}/book/fight/walk`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    walkTo(w, s, await body(c), { writing: play.isWriting(w, s) });
    mendTheirs(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  // The narrator called a fight that did not begin by itself, or was taken back: begin it now, or let it go.
  hono.post(`${base}/book/fight/called/:id`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    if ((await body(c)).yes === true) play.startCalled(w, s, id(c, "id"));
    else skipFightCall(w, s, id(c, "id"));
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/fight/back`, (c) => {
    const w = world(c);
    const s = story(c, w);
    play.takeBackInFight(w, s);
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  hono.post(`${base}/book/opponents`, async (c) => {
    const w = world(c);
    const s = story(c, w);
    bringOpponents(w, s, await body(c), { writing: play.isWriting(w, s) }, { book: book(), setCast: (input) => play.setCast(w, s, input) });
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });

  // The addresses of the rule book's that ask an AI anything, each only when the player presses for it.
  if (app) {
    hono.post(`${base}/book/fight/talk`, async (c) => {
      const w = world(c);
      const s = story(c, w);
      await talkInFight(app, w, s, await body(c), { writing: play.isWriting(w, s) });
      play.nudge(w, s);
      return c.json(play.getState(w, s));
    });

    hono.post(`${base}/book/fight/tell`, async (c) => {
      const w = world(c);
      const s = story(c, w);
      await tellInFight(app, w, s, await body(c), { writing: play.isWriting(w, s) });
      play.nudge(w, s);
      return c.json(play.getState(w, s));
    });

    // The telling is written even when the screen that asked for it goes away meanwhile: the fight is over either way.
    hono.post(`${base}/book/fight/finish`, async (c) => {
      const w = world(c);
      const s = story(c, w);
      await finishFight(app, w, s, await body(c), { writing: play.isWriting(w, s) });
      play.nudge(w, s);
      return c.json(play.getState(w, s));
    });

    hono.post(`${base}/book/opponents/fill`, async (c) => {
      const w = world(c);
      return c.json(await fillOpponents(app, play, w, story(c, w), book(), c.req.raw.signal));
    });

    hono.post(`${base}/check/which`, async (c) => {
      const w = world(c);
      return c.json(await whichRoll(app, play, w, story(c, w), await body(c), c.req.raw.signal));
    });

    hono.post(`${base}/book/attack/which`, async (c) => {
      const w = world(c);
      return c.json(await whichAttack(app, play, w, story(c, w), await body(c), c.req.raw.signal));
    });

    hono.post(`${base}/book/cast/which`, async (c) => {
      const w = world(c);
      return c.json(await whichCast(app, play, w, story(c, w), await body(c), c.req.raw.signal));
    });
  }

  hono.post(`${base}/check/asks/:id/skip`, (c) => {
    const w = world(c);
    const s = story(c, w);
    if (mustRoll(w, s)) throw new UserError("This roll has to be made. The story goes on from how it comes out.", 409);
    skipAsk(w, s, id(c, "id"));
    play.nudge(w, s);
    return c.json(play.getState(w, s));
  });
}
