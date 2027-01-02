// The web address the screen talks to. Every route is thin: it checks what
// came in, calls the part of the app that does the work, and sends back JSON.

import { FRAME_RULES } from "./extensions/frame.ts";
import { sizeOf } from "./db/places.ts";
import { placeOnce, placeWorld } from "./links/placing.ts";
import type { GitHub } from "./extensions/github.ts";
import { extensionRoutes } from "./extensions/routes.ts";
import type { Extensions } from "./extensions/store.ts";
import { bugReport } from "./bugreport.ts";
import { coreView, switchAllCore, switchCore } from "./core.ts";
import { getLogging, promptLogRoutes } from "./promptlogroutes.ts";
import { downloadAs, localStamp } from "./storyfile.ts";
import { isCoreId } from "../shared/core.ts";
import type { PromptLog } from "./promptlog.ts";
import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { compress } from "hono/compress";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { streamSSE } from "hono/streaming";
import type {
  AppState,
  ConnectionInput,
  ConnectionKind,
  ConnectionTestResult,
  Effort,
  AiSwitches,
  FactInput,
  FullScenes,
  MeaningJob,
  MemoryAlike,
  MemoryView,
  NarratorJob,
  NoteTakerJob,
  PersonInput,
  PlaceInput,
  QuestsView,
  SceneInput,
  StreamEvent,
  SuggestedStory,
  WorldDetail,
  WorldInput,
  UnreadableWorld,
} from "../shared/types.ts";
import { cardOfPerson, type PersonExtras } from "../shared/personfile.ts";
import { isOnlyEnemy, keptNote } from "../shared/enemies.ts";
import { cleanPreset, type PresetInput } from "../shared/presets.ts";
import type { PromptEdit } from "../shared/types.ts";
import { usePromptEdits, usePromptEditsOfWorld } from "./edited.ts";
import { useAiOptions, useAiSettingsOfWorld } from "./ai/inforce.ts";
import { AI_JOBS, AI_OPTION_LIMITS, claudeTakes, claudeThinks, cleanAiOptions, hasAiOptions, isAiJob, offeredOnly, openAiTakes, readExtra, standInTakes, type AiJobId } from "../shared/aioptions.ts";
import { markOf, PROMPT_LIST, PROMPT_MAX, promptEdits } from "./promptlist.ts";
import { makeConnector, resolveModel } from "./ai/connect.ts";
import { failures } from "./ai/failures.ts";
import { AiError } from "./ai/types.ts";
import { toConnectionInfo, type AppDb, type ConnectionRow } from "./db/appdb.ts";
import { keptOf, seedStarter, starterInfo, starterOf, STARTERS } from "./db/starter.ts";
import { Welcome } from "./welcome.ts";
import { parseJson, type WorldDb } from "./db/worlddb.ts";
import { inNoWorld, inWorld, worldNow } from "./atworld.ts";
import { dungeonDo } from "./dungeon/dungeon.ts";
import { addRulebookRoutes } from "./rulebook/routes.ts";
import { cardRefused } from "./rulebook/proof.ts";
import { BackupError, type Worlds } from "./db/worlds.ts";
import { backupRoutes } from "./backuproutes.ts";
import type { Backups } from "./backups.ts";
import { deletingRoutes, lastPlayedStillThere } from "./deleting.ts";
import { storyFileRoutes } from "./storyfile.ts";
import { usageRoutes } from "./usage.ts";
import { MeaningError } from "./memory/embedder.ts";
import { MEANING_RULE, SEARCH_LINES, standingOut } from "./memory/meaning.ts";
import { cleanFoundBy } from "./memory/words.ts";
import type { ChangesPage } from "../shared/world.ts";
import { KEY_AGAIN, sameService } from "./errors.ts";
import { Play, UserError } from "./play.ts";
import { loreRoutes } from "./lore/routes.ts";
import { sibylRoutes } from "./sibyl/routes.ts";
import { chatRoutes } from "./chatimport.ts";
import { introRoutes, listIntros } from "./intros.ts";
import { INTRO_LIMITS } from "../shared/stintro.ts";
import { TUNING_LIMITS } from "../shared/rules.ts";
import type { ConditionInput, ConditionRank, ClueInput, CoverInput, HeadsTuning, MaterialView, PhaseCard, RumourInput, Seen } from "../shared/rules.ts";
import { endCondition, giveCondition, listConditions, removeCondition } from "./rules/conditions.ts";
import { resetTagCards, setTagCards, tagCardsView } from "./rules/tagcards.ts";
import { newStoryClock, worldStands } from "./rules/worldclock.ts";
import { listArcs, toArc } from "./rules/phases.ts";
import { listCovers, toCover } from "./rules/covers.ts";
import { getBargains, setBargains } from "./rules/bargain.ts";
import { listRumours, toRumour } from "./rules/rumours.ts";
import type { DoorInfo, DoorKind, LoginResult } from "../shared/remote.ts";
import { PICTURE_MAX_BYTES, pictureKind } from "./picture.ts";
import { betweenView, draftManners, getBetween, mannersOf, setBetween, setGrudge, setNumbers, setManners } from "./rules/between.ts";
import { changeFaction, mendBond, removeBond, removeFaction } from "./links/bonds.ts";
import { removeDeath } from "./links/deaths.ts";
import { getNewPlaces, setNewPlaces } from "./links/newplaces.ts";
import { getLinks, getThings, linkByHand, personPast, placePast, revengePlot, setLinks, setThings, keepVisited, visited, visitedPast, webView, whoHasNow, workOut, workOutOnce } from "./links/web.ts";
import { getNewcomers, setNewcomers } from "./newcomers/keeping.ts";
import { getWord, setWord } from "./rules/wordof.ts";
import { MysteryMaker } from "./truthmaking.ts";
import { getTruth, removeMystery, setTruth, tellMystery } from "./rules/truth.ts";
import { getSetting as bookSetting } from "./rulebook/light.ts";
import { getSeeds, keepSeeds, setSeeds, suggestSeeds } from "./seeds/seeding.ts";
import { getSuggest, setSuggest, suggestMoves } from "./suggesting.ts";
import { daysView, getDays, setDay, setDays } from "./rules/days.ts";
import { suggestDays } from "./rules/dayplan.ts";
import { getTellings, setTellings } from "./tellings.ts";
import { getThinking, setThinking, thoughtOf } from "./thoughts.ts";
import { useThinking } from "./ai/inforce.ts";
import { contextFrom } from "../shared/context.ts";
import { rangeFrom } from "../shared/replylength.ts";
import { MARK_MAX, type ThinkingState } from "../shared/thinking.ts";
import { getLeftOff, setLeftOff } from "./leftoff.ts";
import { Look } from "./look.ts";
import { cleanHex } from "../shared/colour.ts";
import { CHAT_LOOKS, cleanStoryLook, SCENES } from "../shared/storylook.ts";
import { WORLD_HEADER } from "../shared/worldheader.ts";
import { themeFileName } from "../shared/themes.ts";
import { getFresh, setFresh, setStock, setWays, waysView, writeStock } from "./fresh/freshening.ts";
import { LONGEST_MS, type Remote } from "./remote/remote.ts";
import { WINDOW_DEFAULTS, type ServicesView, type ShellKind, type WindowChoices } from "../shared/services.ts";
import type { Services } from "./services.ts";
import { BuiltinVoice } from "./voice/builtin.ts";
import type { Updater } from "./update.ts";
import type { BranchCheck, UpdateView } from "../shared/update.ts";
import { pictureRoutes } from "./pictures/routes.ts";
import { voiceRoutes } from "./voice/routes.ts";

export interface AppDeps {
  app: AppDb;
  worlds: Worlds;
  play: Play;
  version: string;
  /** Folder holding the built screen. Left out in tests. */
  webDir?: string;
  /** Host names this server answers to, besides localhost. */
  allowedHosts?: string[];
  /**
   * Which door this server is. "local" (the default) is the PC's own browser.
   * "outside" is every other device: nothing is answered without signing in.
   * Signed in, it can do what the PC can (see "Everything from a phone" in
   * docs/decisions.md for the two things that ask for more there).
   */
  door?: DoorKind;
  /** The books of the door for other devices: its password, guesses and sign-ins. */
  remote?: Remote;
  /** Everything that runs in the background, for the Settings page to list. Left out in tests. */
  services?: Services;
  /** How this Cerberus is shown to its player: its own window, or a console and a browser. */
  shell?: ShellKind;
  /** Made up at every start. Tells this running Cerberus from any other on the PC. */
  instance?: string;
  /** The Update button's work. Left out in tests, and then Settings says this copy cannot update itself. */
  update?: Updater;
  /** Starts the whole app over after an update. Only the app window hands one in. */
  restart?: (unattended: boolean) => void;
  /** Whether the first launch is waiting. Left out, one is made that goes by the worlds folder alone. */
  welcome?: Welcome;
  /** The backups that make themselves, and the folder all is saved in. Left out in most tests. */
  backups?: { backups: Backups; dataDir: string };
  /** The prompt log. Left out in most tests, and then nothing is logged. */
  promptLog?: PromptLog;
  /** Extensions made by other people. Left out in tests that have none. */
  extensions?: Extensions;
  github?: GitHub;
  /** Cerberus's own voice: one for both doors. Left out in tests, where there is then none. */
  builtinVoice?: BuiltinVoice;
}

/** What a browser may load and do on a Cerberus page: only Cerberus's own files, and no other site may frame it. */
const CONTENT_RULES = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  // A line read aloud is fetched by the page and played from its own memory.
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  // An extension's frame, and nowhere that it could be sent from there.
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** Headers that a tunnel or a proxy adds. The PC's own browser never sends them. */
const FORWARDED = ["cf-connecting-ip", "cf-ray", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "forwarded"];

/**
 * The most a signed-in device may send in one request. A chat file of 64 MB
 * travels as JSON, which is longer than the file. A world's backup has its
 * own limit, the same as at the PC. Cloudflare's free tunnel takes 100 MB.
 */
const OUTSIDE_MAX_BYTES = 128 * 1024 * 1024;
/** The most anyone may send before they have signed in: a password and nothing else. */
const LOGIN_MAX_BYTES = 8 * 1024;
const LOCAL_DOOR: DoorInfo = { door: "local", signedIn: true, waitSeconds: 0, shut: false };
/** The most a theme's file may hold. A real one is about two thousand letters. */
const THEME_FILE_MAX = 64 * 1024;

// ---- reading what came in ---------------------------------------------------

type Body = Record<string, unknown>;

async function body(c: Context): Promise<Body> {
  try {
    const b: unknown = await c.req.json();
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Body;
  } catch {
    // fall through
  }
  throw new UserError("The request was not understood.");
}

/** What the screen calls the boxes that are most often given more than they hold. */
const BOX_NAMES: Readonly<Record<string, string>> = {
  summary: "In one line",
  look: "How they look",
  voice: "How they talk",
  sampleLines: "A few lines in their voice",
  want: "What they want",
  refuses: "What they will not do",
  notes: "Anything else the narrator should know",
  privateNotes: "Your own notes",
  premise: "What is this world",
  style: "How it should be written",
  description: "What it is like",
  opening: "How it opens",
};

/** Says which box holds too much, how much, and by how much to cut it. */
function tooLong(key: string, length: number, max: number): string {
  const n = (count: number): string => count.toLocaleString("en-GB");
  const box = BOX_NAMES[key] ? `\u201c${BOX_NAMES[key]}\u201d` : `One of the boxes ("${key}")`;
  return `${box} holds ${n(length)} characters, and ${n(max)} is the most it can take. Shorten it by ${n(length - max)} and save again.`;
}

function str(b: Body, key: string, max = 20_000): string {
  const v = b[key];
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") throw new UserError(`"${key}" should be text.`);
  if (v.length > max) throw new UserError(tooLong(key, v.length, max));
  return v;
}

function int(b: Body, key: string, fallback?: number): number {
  const v = b[key];
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  if (fallback !== undefined && (v === undefined || v === null)) return fallback;
  throw new UserError(`"${key}" should be a number.`);
}

function intList(b: Body, key: string): number[] {
  const v = b[key];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new UserError(`"${key}" should be a list.`);
  return v.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).map((x) => Math.trunc(x));
}

function oneOf<T extends string>(b: Body, key: string, allowed: readonly T[], fallback: T): T {
  const v = b[key];
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

const KINDS: readonly ConnectionKind[] = ["anthropic", "openai", "standin"];
const EFFORTS: readonly Effort[] = ["default", "low", "medium", "high", "xhigh", "max"];
const FULL_SCENES: readonly FullScenes[] = ["current", "previous", "all"];

/** The largest world backup that can be restored. */
const MAX_BACKUP_BYTES = 512 * 1024 * 1024;

function strList(b: Body, key: string, maxItems: number, maxLength: number): string[] {
  const v = b[key];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new UserError(`"${key}" should be a list.`);
  return v
    .filter((x): x is string => typeof x === "string")
    .map((x) => x.trim().slice(0, maxLength))
    .filter(Boolean)
    .slice(0, maxItems);
}

function factInput(b: Body): FactInput {
  const text = str(b, "text", 600).trim();
  if (!text) throw new UserError("Write what should be remembered.");
  return {
    text,
    about: strList(b, "about", 12, 120),
    knowerIds: intList(b, "knowerIds"),
    since: str(b, "since", 80).trim(),
    pinned: b.pinned === true,
    ...(Array.isArray(b.foundBy) ? { foundBy: cleanFoundBy(strList(b, "foundBy", 24, 40), text) } : {}),
    ...(b.saidById === null ? { saidById: null } : typeof b.saidById === "number" ? { saidById: Math.trunc(b.saidById) } : {}),
    storyId: typeof b.storyId === "number" ? Math.trunc(b.storyId) : null,
  };
}

function connectionInput(b: Body): ConnectionInput {
  const kind = oneOf(b, "kind", KINDS, "anthropic");
  const name = str(b, "name", 80).trim();
  if (!name) throw new UserError("Give the connection a name.");
  const baseUrl = str(b, "baseUrl", 500).trim();
  if (baseUrl && !/^https?:\/\//i.test(baseUrl)) {
    throw new UserError("The address should start with http:// or https://.");
  }
  if (kind === "openai" && !baseUrl) throw new UserError("An OpenAI-style connection needs an address.");
  return {
    name,
    kind,
    baseUrl,
    apiKey: str(b, "apiKey", 500),
    defaultModel: str(b, "defaultModel", 200).trim(),
    refusalFallback: b.refusalFallback === true,
  };
}

function personColour(b: Body): string {
  const typed = str(b, "colour", 40).trim();
  const colour = cleanHex(typed);
  if (typed && !colour) throw new UserError("A colour is written as # and six letters or numbers, such as #c9a0dc.");
  return colour ?? "";
}

function personInput(b: Body): PersonInput {
  const name = str(b, "name", 80).trim();
  if (!name) throw new UserError("A person needs a name.");
  if (/[[\]\n]/.test(name)) throw new UserError("A name can't contain square brackets.");
  return {
    name,
    role: oneOf(b, "role", ["player", "cast"] as const, "cast"),
    summary: str(b, "summary", 300),
    look: str(b, "look", 4000),
    voice: str(b, "voice", 4000),
    sampleLines: str(b, "sampleLines", 4000),
    want: str(b, "want", 1000),
    refuses: str(b, "refuses", 1000),
    notes: str(b, "notes", 8000),
    privateNotes: str(b, "privateNotes", 8000),
    // A form that knows nothing of colours sends none, and the one they have stays.
    ...(b.colour === undefined ? {} : { colour: personColour(b) }),
  };
}

function placeInput(b: Body): PlaceInput {
  const name = str(b, "name", 120).trim();
  if (!name) throw new UserError("A place needs a name.");
  return {
    name,
    description: str(b, "description", 4000),
    ...(b.area === undefined ? {} : { area: str(b, "area", 120) }),
    ...(b.size === undefined ? {} : { size: sizeOf(b.size) }),
    ...(b.inside === undefined ? {} : { inside: b.inside === null ? null : int(b, "inside") }),
  };
}

function sceneInput(b: Body): SceneInput {
  return { place: str(b, "place", 200), storyTime: str(b, "storyTime", 40), weather: str(b, "weather", 120) };
}

function worldInput(b: Body): WorldInput {
  const name = str(b, "name", 80).trim();
  if (!name) throw new UserError("A world needs a name.");
  return {
    name,
    premise: str(b, "premise", 8000),
    style: str(b, "style", 4000),
    ...(typeof b.presetId === "string" ? { presetId: b.presetId.slice(0, 80) } : {}),
  };
}

// ---- the app ----------------------------------------------------------------

export function createApp(deps: AppDeps): Hono {
  const { app: appDb, worlds, play } = deps;
  const hono = new Hono();
  const look = new Look(appDb);
  const welcome = deps.welcome ?? new Welcome(appDb, worlds);
  const hosts = new Set(["localhost", "127.0.0.1", "[::1]", ...(deps.allowedHosts ?? [])].map((h) => h.toLowerCase()));
  const outside = deps.door === "outside";
  const remote = deps.remote;
  if (outside && !remote) throw new Error("The outside door cannot be built without its books.");

  // Every answer, from either door.
  hono.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    // An extension's frame is the one page that is framed, and it brings rules of its own, far stricter than these.
    if (c.res.headers.get("Content-Security-Policy") !== FRAME_RULES) {
      c.header("X-Frame-Options", "DENY");
      c.header("Content-Security-Policy", CONTENT_RULES);
    }
    // Nothing a story holds should be kept by a browser or by anything in between.
    if (c.req.path.startsWith("/api/")) c.header("Cache-Control", "no-store");
  });

  /** True when the request crossed the internet encrypted. The tunnel says so in a header. */
  const overHttps = (c: Context): boolean =>
    (c.req.header("x-forwarded-proto") ?? "").split(",")[0]?.trim().toLowerCase() === "https";
  // Over https the cookie carries the "__Host-" mark, which stops any other site,
  // even one whose address ends the same way, from planting a cookie of that name.
  const cookieName = (c: Context): string => (overHttps(c) ? "__Host-cerberus" : "cerberus");
  const cookieOf = (c: Context): string | undefined => getCookie(c, cookieName(c));

  if (!outside) {
    // Only answer requests that were meant for this app. Without this, a web page
    // open in the same browser could quietly talk to Cerberus behind your back.
    hono.use("/api/*", async (c, next) => {
      const host = (c.req.header("host") ?? "").toLowerCase().replace(/:\d+$/, "");
      if (host && !hosts.has(host)) return c.json({ error: "This address is not allowed to use Cerberus." }, 403);
      // This door asks for no password, so it must never be the one a tunnel points at.
      if (FORWARDED.some((h) => c.req.header(h) !== undefined)) {
        return c.json({ error: "This door is for the PC itself. Other devices come in by the door that asks for a password." }, 403);
      }
      const origin = c.req.header("origin");
      if (origin) {
        let originHost = "";
        try {
          originHost = new URL(origin).hostname.toLowerCase();
        } catch {
          // leave empty
        }
        const bare = originHost.includes(":") ? `[${originHost}]` : originHost;
        if (!hosts.has(originHost) && !hosts.has(bare)) {
          return c.json({ error: "This page is not allowed to use Cerberus." }, 403);
        }
      }
      await next();
    });
  } else if (remote) {
    // What goes out by this door crosses the internet, on this PC's own upload,
    // and a story is fetched whole several times for every reply. Words pack
    // down to a fraction of their size, so they are packed for any browser that
    // says it can unpack them. The stream of a reply being written is left as
    // it is (packing would hold its words back), and so are pictures, sound and
    // a world's backup, which are packed already or are not text.
    hono.use("*", compress());

    // Nobody outside gets to fill this PC's memory with one enormous request.
    const tooBig = (c: Context): Response => c.json({ error: "That is more than Cerberus takes in one go." }, 413);
    hono.use("/api/login", bodyLimit({ maxSize: LOGIN_MAX_BYTES, onError: tooBig }));
    hono.use("/api/logout", bodyLimit({ maxSize: LOGIN_MAX_BYTES, onError: tooBig }));

    hono.use("*", async (c, next) => {
      const path = c.req.path;
      const isApi = path.startsWith("/api/");
      const proto = (c.req.header("x-forwarded-proto") ?? "").split(",")[0]?.trim().toLowerCase();
      const host = (c.req.header("x-forwarded-host") ?? c.req.header("host") ?? "").toLowerCase();

      // Without https the password and the story would cross the internet for anyone to read.
      if (proto === "http") {
        if (isApi || !/^[a-z0-9.-]+(:\d+)?$/.test(host)) return c.json({ error: "Open this address with https:// in front." }, 400);
        const url = new URL(c.req.url);
        return c.redirect(`https://${host}${url.pathname}${url.search}`, 308);
      }
      if (proto === "https") c.header("Strict-Transport-Security", "max-age=86400");

      // The screen's own files are the same for everyone and hold nothing private.
      if (!isApi) return next();

      // Only Cerberus's own page may ask. A page on any other site is turned away,
      // even if the browser it runs in is signed in here.
      const site = c.req.header("sec-fetch-site");
      if (site && site !== "same-origin" && site !== "none") {
        return c.json({ error: "This page is not allowed to use Cerberus." }, 403);
      }
      const origin = c.req.header("origin");
      if (origin) {
        let originHost = "";
        try {
          originHost = new URL(origin).host.toLowerCase();
        } catch {
          // leave empty
        }
        const direct = (c.req.header("host") ?? "").toLowerCase();
        if (!originHost || (originHost !== host && originHost !== direct)) {
          return c.json({ error: "This page is not allowed to use Cerberus." }, 403);
        }
      }

      const open =
        (c.req.method === "GET" && path === "/api/door") ||
        (c.req.method === "POST" && (path === "/api/login" || path === "/api/logout"));
      if (!open && !remote.session(cookieOf(c))) {
        return c.json({ error: "Sign in to go on.", signIn: true }, 401);
      }
      await next();
    });

    // Only what comes after the sign-in may be large, so this limit stands behind it.
    const roomy = bodyLimit({ maxSize: OUTSIDE_MAX_BYTES, onError: tooBig });
    const backupSized = bodyLimit({ maxSize: MAX_BACKUP_BYTES, onError: tooBig });
    hono.use("/api/*", (c, next) => (c.req.path === "/api/worlds/restore" ? backupSized : roomy)(c, next));
  }

  hono.onError((err, c) => {
    if (err instanceof UserError) return c.json({ error: err.message }, err.status as 400);
    console.error(err);
    return c.json({ error: `Something went wrong inside Cerberus: ${err.message}` }, 500);
  });

  const world = (c: Context): WorldDb => {
    const w = worlds.get(c.req.param("world") ?? "");
    if (!w) {
      throw new UserError(
        worlds.isDeleted(c.req.param("world") ?? "") ? "That world was deleted. It can be put back from the page that lists your worlds." : "That world doesn't exist.",
        404,
      );
    }
    return w;
  };
  const id = (c: Context, name: string): number => {
    const n = Number(c.req.param(name));
    if (!Number.isInteger(n) || n <= 0) throw new UserError("That address doesn't exist.", 404);
    return n;
  };

  // A world's own spells are known by name for as long as a request for it lasts, with all it sets going (docs/rulebook.md R200).
  const ofWorld: MiddlewareHandler = async (c, next) => {
    const w = worlds.get(c.req.param("world") ?? "");
    await (w ? inWorld(w, next) : inNoWorld(next));
  };
  // Settings has one address for every world, and says beside it which world it is showing. A world that has gone since is none.
  // A request that names none is for none, even at the door for other devices, which was opened by a request of its own and
  // would hand on that one's world.
  hono.use("/api/*", async (c, next) => {
    const named = c.req.header(WORLD_HEADER) ?? c.req.query("of") ?? "";
    const w = named && !c.req.path.startsWith("/api/worlds/") ? worlds.get(named) : undefined;
    await (w ? inWorld(w, next) : inNoWorld(next));
  });
  hono.use("/api/worlds/:world", ofWorld);
  hono.use("/api/worlds/:world/*", ofWorld);

  // A sealed story is played by the app. Until it is opened, no address reads
  // it or touches it: to every screen it does not exist.
  const unsealed: MiddlewareHandler = async (c, next) => {
    const n = Number(c.req.param("story"));
    if (Number.isInteger(n) && worlds.get(c.req.param("world") ?? "")?.getStory(n)?.sealed === 1) {
      return c.json({ error: "That story doesn't exist in this world." }, 404);
    }
    await next();
  };
  hono.use("/api/worlds/:world/stories/:story", unsealed);
  hono.use("/api/worlds/:world/stories/:story/*", unsealed);
  /**
   * A story that is named in what was sent, not in the address. The same rule
   * holds: a sealed one is no story at all, so nothing is filed in it and
   * nothing of it, not even its clock, comes back.
   */
  const namedStory = (w: WorldDb, storyId: number | null | undefined) => {
    const story = storyId == null ? undefined : w.getStory(storyId);
    return story && story.sealed !== 1 ? story : undefined;
  };

  const state = (): AppState => ({
    version: deps.version,
    settingsOf: worldNow()?.id ?? null,
    settingsFirst: worldNow() ? null : (lastPlayedStillThere(worlds, appDb.getSetting<AppState["lastPlayed"]>("lastPlayed", null))?.worldId ?? worlds.summaries()[0]?.id ?? null),
    door: outside ? "outside" : "local",
    // Of a key, any screen is shown its last letters and no more.
    connections: appDb.listConnections().map(toConnectionInfo),
    narrator: appDb.getNarrator(),
    noteTaker: appDb.getNoteTaker(),
    tracker: appDb.getTracker(),
    newcomers: getNewcomers(appDb),
    newPlaces: getNewPlaces(appDb),
    links: getLinks(appDb),
    inventory: getThings(appDb),
    between: getBetween(appDb),
    word: getWord(appDb),
    days: getDays(appDb),
    seeds: getSeeds(appDb),
    fresh: getFresh(appDb),
    bargains: getBargains(appDb),
    evil: appDb.getHead("evil"),
    chaos: appDb.getHead("chaos"),
    pretend: appDb.getPretend(),
    sibyl: appDb.getSibyl(),
    pretendIsNarrator: play.second.sameAsNarrator(),
    ideas: getSuggest(appDb),
    truth: getTruth(appDb),
    keepTellings: getTellings(appDb),
    leftOff: getLeftOff(appDb),
    thinking: thinkingState(),
    heads: appDb.getTuning(),
    lastPlayed: lastPlayedStillThere(worlds, appDb.getSetting<AppState["lastPlayed"]>("lastPlayed", null)),
    totalCostUsd: appDb.getSetting<number>("cost.total", 0),
    look: look.state(),
    storyLook: cleanStoryLook(appDb.getSetting<unknown>("storyLook", null)),
    firstLaunch: welcome.waiting(),
    phoneLink: remote?.isOn() ?? false,
    presets: appDb.listPresets(),
  });

  // the rule book: reading it, and playing by it in a world that has it switched on. Kept in its own file.

  addRulebookRoutes(hono, { app: appDb, worlds, play });

  hono.get("/api/state", (c) => c.json(state()));

  // Cerberus Core: the pieces that come with it, each with a switch and one for all

  hono.get("/api/core", (c) => c.json(coreView(appDb)));

  hono.put("/api/core", async (c) => {
    const b = await body(c);
    if (typeof b.on !== "boolean") throw new UserError("Say whether it is on.");
    if (b.piece === undefined) return c.json(switchAllCore(appDb, b.on));
    if (!isCoreId(b.piece)) throw new UserError("Cerberus Core has no such piece.", 404);
    return c.json(switchCore(appDb, b.piece, b.on));
  });

  /** A plain text file to send with a bug. It never holds a key, a story or anything somebody typed. */
  hono.get("/api/bug-report", async (c) => {
    const now = state();
    const text = bugReport({
      state: now,
      core: coreView(appDb),
      logging: getLogging(appDb),
      meaning: appDb.getMeaning(),
      prompts: Object.keys(appDb.getPromptEdits()),
      switches: Object.keys(appDb.getAiOptions()),
      worlds: worlds.ids().length,
      extensions: deps.extensions?.list() ?? [],
      against: (await deps.update?.against()) ?? null,
      now: new Date(),
    });
    // Notepad reads this as it should only with Windows line ends.
    return c.body(text.replace(/\n/g, "\r\n"), 200, { "content-type": "text/plain; charset=utf-8", "content-disposition": downloadAs(`Cerberus bug report ${localStamp(new Date()).slice(0, 10)}.txt`), "cache-control": "no-store" });
  });

  // the door

  /** Which door this is and whether the device is signed in. The one thing any screen may ask first. */
  hono.get("/api/door", (c) => c.json(outside && remote ? remote.doorInfo(cookieOf(c)) : LOCAL_DOOR));

  hono.post("/api/login", async (c) => {
    if (!outside || !remote) return c.json({ ok: true } satisfies LoginResult);
    const b = await body(c);
    const password = typeof b.password === "string" ? b.password.slice(0, 2000) : "";
    const { result, token } = await remote.login(password, c.req.header("user-agent"));
    if (token) {
      // The cookie cannot be read by any script, is sent only to this address,
      // and never along with a request that another site started.
      setCookie(c, cookieName(c), token, {
        path: "/",
        httpOnly: true,
        secure: overHttps(c),
        sameSite: "Strict",
        maxAge: Math.floor(LONGEST_MS / 1000),
      });
    }
    return c.json(result);
  });

  hono.post("/api/logout", (c) => {
    if (outside && remote) {
      remote.logout(cookieOf(c));
      deleteCookie(c, cookieName(c), { path: "/", secure: overHttps(c) });
    }
    return c.json({ ok: true });
  });

  // The door itself, from the PC or from a device that has signed in. A device
  // that wants a new password has to know the one in use: a phone left lying
  // signed in is then not enough to shut its owner out.
  if (remote) {
    const token = (c: Context): string | undefined => (outside ? cookieOf(c) : undefined);
    const standing = (c: Context): Response => c.json(remote.status(token(c)));

    hono.get("/api/remote", standing);
    hono.get("/api/remote/suggest", (c) => c.json({ password: remote.suggest() }));
    hono.put("/api/remote/password", async (c) => {
      const b = await body(c);
      const password = str(b, "password", 2000);
      if (outside) await remote.changePassword(str(b, "current", 2000), password, cookieOf(c), c.req.header("user-agent"));
      else await remote.setPassword(password);
      return standing(c);
    });
    hono.post("/api/remote/on", async (c) => {
      await remote.turn(true);
      return standing(c);
    });
    hono.post("/api/remote/off", async (c) => {
      if (outside) {
        // Answer first: closing the door cuts off the very device that asked.
        setTimeout(() => void remote.turn(false).catch((err: unknown) => console.error(err)), 150);
        return c.json({ ...remote.status(token(c)), on: false });
      }
      await remote.turn(false);
      return standing(c);
    });
    hono.post("/api/remote/reopen", (c) => {
      remote.reopen();
      return standing(c);
    });
    hono.post("/api/remote/tunnel", (c) => {
      if (outside) {
        // The same: the tunnel that carries the answer is about to be ended.
        setTimeout(() => {
          try {
            remote.restartTunnel();
          } catch (err) {
            // It was switched off in between. The page shows how it stands.
            if (!(err instanceof UserError)) console.error(err);
          }
        }, 150);
      } else remote.restartTunnel();
      return standing(c);
    });
    hono.post("/api/remote/program", (c) => {
      remote.fetchProgram();
      return standing(c);
    });
    hono.post("/api/remote/sign-out", async (c) => {
      const b = await body(c);
      remote.signOut(typeof b.id === "string" ? b.id : undefined);
      return standing(c);
    });
  }

  // what runs in the background
  //
  // None of it has a window, so this is where it can be seen.

  const windowChoices = (): WindowChoices => ({ ...WINDOW_DEFAULTS, ...appDb.getSetting<Partial<WindowChoices>>("window.choices", {}) });
  const servicesView = (): ServicesView => ({
    shell: deps.shell ?? "console",
    instance: deps.instance ?? "",
    since: (deps.services?.since ?? new Date(0)).toISOString(),
    services: deps.services?.list() ?? [],
    window: windowChoices(),
  });

  hono.get(
    "/api/services",
    (c) => c.json(servicesView()),
  );
  hono.put(
    "/api/window",
    async (c) => {
      const b = await body(c);
      if (typeof b.stayForDevices !== "boolean") throw new UserError('"stayForDevices" should be true or false.');
      appDb.setSetting("window.choices", { ...windowChoices(), stayForDevices: b.stayForDevices });
      return c.json(servicesView());
    },
  );

  // updating
  //
  // Fetching a newer version of Cerberus itself, or another branch of it.
  // It only ever moves the code forward along the branch the PC chose, from
  // the place the PC fetched it from.

  const NO_UPDATE: UpdateView = {
    can: false,
    why: "This Cerberus cannot update itself.",
    branch: "",
    commit: "",
    when: "",
    subject: "",
    branches: [],
    behind: null,
    news: [],
    looked: null,
    changed: [],
    waiting: false,
    canRestart: false,
  };
  // Looking, updating and starting over are open to a device that signed in: whoever plays from a phone can
  // bring Cerberus up to date from there, and move it to another branch. Nothing reaches these from outside
  // without signing in. A branch whose Cerberus could not be left again from outside is refused there
  // until the device says it means it.
  hono.get("/api/update", async (c) => c.json(deps.update ? await deps.update.view() : NO_UPDATE));
  hono.post("/api/update/look", async (c) => c.json(deps.update ? await deps.update.look() : NO_UPDATE));
  hono.post("/api/update", async (c) => {
    if (!deps.update) throw new UserError(NO_UPDATE.why, 409);
    return c.json(await deps.update.update());
  });
  hono.post("/api/update/branch", async (c) => {
    if (!deps.update) throw new UserError(NO_UPDATE.why, 409);
    const b = await body(c);
    if (typeof b.branch !== "string" || !b.branch) throw new UserError('"branch" should be the name of a branch.');
    const check: BranchCheck = { back: await deps.update.wayBack(b.branch) };
    return c.json(check);
  });
  hono.post("/api/update/switch", async (c) => {
    if (!deps.update) throw new UserError(NO_UPDATE.why, 409);
    const b = await body(c);
    if (typeof b.branch !== "string" || !b.branch) throw new UserError('"branch" should be the name of a branch.');
    if (outside && b.anyway !== true && !(await deps.update.wayBack(b.branch))) {
      throw new UserError(
        `The version on "${b.branch}" cannot switch branches from another device. Once Cerberus is there, the way back to this branch is at the PC only. Nothing was changed.`,
        409,
      );
    }
    return c.json(await deps.update.switchTo(b.branch));
  });
  hono.post("/api/update/restart", (c) => {
    const restart = deps.restart;
    if (!restart) throw new UserError("This Cerberus cannot start itself over. Close it and start it again at the PC.", 409);
    // Answer first: the answer could not be sent once everything is stopping. Asked from another device,
    // nobody is at the PC to answer a question on the way back up.
    setTimeout(() => restart(outside), 150);
    return c.json({ ok: true });
  });

  // connections
  //
  // A connection holds a key. Changing where a connection points would send
  // its saved key to the new address, so for that the key has to be typed
  // again, at the PC as well as on a phone: nothing that can press a button or
  // call this address gets a saved key out.

  const keyStays = (row: ConnectionRow | undefined, input: ConnectionInput): void => {
    if (!row?.api_key || input.apiKey?.trim()) return;
    if (row.kind !== input.kind || !sameService(row.base_url, input.baseUrl)) throw new UserError(KEY_AGAIN, 409);
  };

  /** Where Cerberus has no narrator to give a world that chose none, this AI is it from now on. */
  const narratesWhereNobodyDoes = (connectionId: number, model: string): void =>
    inNoWorld(() => {
      const job = appDb.getNarrator();
      if (job.connectionId === null) appDb.setNarrator({ ...job, connectionId, model });
    });

  hono.post(
    "/api/connections",
    async (c) => {
      const row = appDb.createConnection(connectionInput(await body(c)));
      // The first connection becomes the narrator's, in every world, so a new player can start at once.
      narratesWhereNobodyDoes(row.id, "");
      return c.json(state());
    },
  );

  hono.put(
    "/api/connections/:id",
    async (c) => {
      const input = connectionInput(await body(c));
      keyStays(appDb.getConnection(id(c, "id")), input);
      const row = appDb.updateConnection(id(c, "id"), input);
      if (!row) throw new UserError("That connection doesn't exist.", 404);
      return c.json(state());
    },
  );

  hono.delete(
    "/api/connections/:id",
    (c) => {
      inNoWorld(() => appDb.deleteConnection(id(c, "id")));
      return c.json(state());
    },
  );

  /** Try a connection, saved or not, by asking it for one word. */
  hono.post("/api/connections/test", async (c) => {
    const b = await body(c);
    const input = connectionInput(b);
    const existing = typeof b.id === "number" ? appDb.getConnection(b.id) : undefined;
    keyStays(existing, input);
    const row: ConnectionRow = {
      id: existing?.id ?? 0,
      name: input.name,
      kind: input.kind,
      base_url: input.baseUrl,
      api_key: input.apiKey?.trim() || existing?.api_key || "",
      default_model: input.defaultModel,
      refusal_fallback: input.refusalFallback ? 1 : 0,
    };
    const model = resolveModel(row, str(b, "model", 200));
    const where = { name: row.name, address: row.base_url, model };
    const started = Date.now();
    let result: ConnectionTestResult;
    try {
      if (!model) throw new AiError(failures.notFound({ ...where, model: "(no model chosen)" }, "No model name was given."));
      const connector = makeConnector(row);
      const reply = await connector.stream(
        {
          prompt: {
            system: [{ label: "Test", text: "This is a connection test from an app called Cerberus." }],
            messages: [{ role: "user", parts: [{ label: "Test", text: "Reply with the single word: ready" }] }],
          },
          model,
          effort: "default",
          maxTokens: 2048,
          signal: AbortSignal.timeout(60_000),
          log: { job: "test", worldId: null, storyId: null },
        },
        () => {},
      );
      const words = reply.text.trim().replace(/\s+/g, " ");
      const sample = words.length > 120 ? `${words.slice(0, 120)}…` : words;
      if (reply.problem === "refusal") throw new AiError(failures.refusal(where, reply.problemDetail));
      if (!sample) throw new AiError(failures.empty(where, `Stop reason: ${reply.stopReason || "none given"}`));
      result = { ok: true, model: reply.model || model, ms: Date.now() - started, sample, failure: null };
    } catch (err) {
      const failure =
        err instanceof AiError ? err.failure : failures.unknown(where, err instanceof Error ? err.message : String(err));
      result = { ok: false, model, ms: Date.now() - started, sample: "", failure };
    }
    return c.json(result);
  });

  hono.get("/api/connections/:id/models", async (c) => {
    const row = appDb.getConnection(id(c, "id"));
    if (!row) throw new UserError("That connection doesn't exist.", 404);
    return c.json({ models: await makeConnector(row).listModels() });
  });

  hono.put("/api/narrator", async (c) => {
    const b = await body(c);
    const connectionId = b.connectionId === null ? null : int(b, "connectionId");
    if (connectionId !== null && !appDb.getConnection(connectionId)) {
      throw new UserError("That connection doesn't exist.", 404);
    }
    const now = appDb.getNarrator();
    const job: NarratorJob = {
      connectionId,
      model: str(b, "model", 200).trim(),
      effort: oneOf(b, "effort", EFFORTS, "medium"),
      ...rangeFrom({ minWords: b.minWords ?? now.minWords, maxWords: b.maxWords ?? now.maxWords }),
      cutEchoes: typeof b.cutEchoes === "boolean" ? b.cutEchoes : now.cutEchoes,
      fullScenes: oneOf(b, "fullScenes", FULL_SCENES, now.fullScenes),
      ...contextFrom(b, now),
    };
    appDb.setNarrator(job);
    if (connectionId !== null) narratesWhereNobodyDoes(connectionId, job.model);
    return c.json(state());
  });

  // every prompt the app runs on, and the person's own version of any of them

  /** What Settings is shown, with only real changes put in force. */
  const prompts = (): PromptEdit[] => {
    const list = promptEdits(appDb.getPromptEdits());
    if (!worldNow()) usePromptEdits(Object.fromEntries(list.filter((p) => p.text !== null).map((p) => [p.id, p.text as string])));
    return list;
  };
  // In force from the moment the app is up. Each world goes by its own.
  prompts();
  usePromptEditsOfWorld(() => (worldNow() ? Object.fromEntries(Object.entries(appDb.getPromptEdits()).map(([id, e]) => [id, e.text])) : null));

  hono.get("/api/prompts", (c) => {
    return c.json({ prompts: prompts() });
  });

  hono.put("/api/prompts/:id", async (c) => {
    const listed = PROMPT_LIST.find((p) => p.id === c.req.param("id"));
    if (!listed) throw new UserError("That prompt doesn't exist.", 404);
    const text = str(await body(c), "text", PROMPT_MAX).replace(/\r\n/g, "\n");
    if (!text.trim()) throw new UserError("A prompt can't be empty. To go back to how it was, restore the default.");
    // Saving the default's own words is going back to the default.
    appDb.setPromptEdit(listed.id, text === listed.theDefault ? null : { text, base: markOf(listed.theDefault) });
    return c.json({ prompts: prompts() });
  });

  hono.delete("/api/prompts/:id", (c) => {
    const listed = PROMPT_LIST.find((p) => p.id === c.req.param("id"));
    if (!listed) throw new UserError("That prompt doesn't exist.", 404);
    appDb.setPromptEdit(listed.id, null);
    return c.json({ prompts: prompts() });
  });

  hono.delete("/api/prompts", (c) => {
    appDb.clearPromptEdits();
    return c.json({ prompts: prompts() });
  });

  // the AI's own switches, for each job

  /** The connection, model and effort a job would use right now. */
  const jobNow = (id: AiJobId): { row: ConnectionRow | null; model: string; effort: Effort } => {
    const narrator = appDb.getNarrator();
    if (id === "narrator") {
      const row = narrator.connectionId === null ? null : (appDb.getConnection(narrator.connectionId) ?? null);
      return { row, model: row ? resolveModel(row, narrator.model) : "", effort: narrator.effort };
    }
    if (id === "tracker") {
      // The tracker goes by the note-taker's AI unless it was given one of its own.
      const notes = jobNow("noteTaker");
      const tracker = appDb.getTracker();
      const typed = tracker.model.trim();
      if (tracker.connectionId === null) return { row: notes.row, model: notes.row && typed ? resolveModel(notes.row, typed) : notes.model, effort: tracker.effort };
      const row = appDb.getConnection(tracker.connectionId) ?? null;
      return { row, model: row ? resolveModel(row, typed || (row.id === notes.row?.id ? notes.model : "")) : "", effort: tracker.effort };
    }
    const own = id === "noteTaker" ? appDb.getNoteTaker() : id === "pretend" ? appDb.getPretend() : id === "sibyl" ? appDb.getSibyl() : appDb.getHead(id);
    const connectionId = own.connectionId ?? narrator.connectionId;
    const row = connectionId === null ? null : (appDb.getConnection(connectionId) ?? null);
    const same = connectionId === narrator.connectionId;
    return { row, model: row ? resolveModel(row, own.model.trim() || (same ? narrator.model : "")) : "", effort: own.effort };
  };

  /** The narrator's thinking as Settings shows it, with the marks put in force. */
  function thinkingState(): ThinkingState {
    const kept = getThinking(appDb);
    if (!worldNow()) useThinking(kept);
    const now = jobNow("narrator");
    const kind = now.row?.kind ?? null;
    const options = cleanAiOptions(appDb.getAiOptions().narrator);
    const does = kind === "anthropic" ? claudeThinks(now.model) : null;
    return {
      ...kept,
      kind,
      model: now.model,
      effort: now.effort,
      ask: options.thinking,
      sendEffort: options.sendEffort,
      canStop: kind === "anthropic" && offeredOnly({ ...options, thinking: "off" }, claudeTakes(now.model, now.effort)).thinking === "off",
      leftAlone: does === null ? "unknown" : does.unasked ? "thinks" : "rests",
    };
  }

  /** What Settings is shown, with what is set put in force. */
  const aiSwitches = (): AiSwitches[] => {
    const stored = appDb.getAiOptions();
    if (!worldNow()) useAiOptions(stored);
    return AI_JOBS.map((job) => {
      const now = jobNow(job.id);
      const options = cleanAiOptions(stored[job.id]);
      const kind = now.row?.kind ?? null;
      return {
        id: job.id,
        name: job.name,
        about: job.about,
        connection: now.row?.name ?? null,
        kind,
        model: now.model,
        effort: now.effort,
        options,
        changed: hasAiOptions(options),
        takes: kind === "openai" ? openAiTakes() : kind === "standin" ? standInTakes() : claudeTakes(now.model, now.effort),
      };
    });
  };
  // In force from the moment the app is up.
  aiSwitches();
  useThinking(getThinking(appDb));
  useAiSettingsOfWorld(() => (worldNow() ? { thinking: () => getThinking(appDb), options: (job) => appDb.getAiOptions()[job] } : null));

  hono.get("/api/ai-switches", (c) => {
    return c.json({ jobs: aiSwitches() });
  });

  hono.put("/api/ai-switches/:job", async (c) => {
    const job = c.req.param("job");
    if (!isAiJob(job)) throw new UserError("That job doesn't exist.", 404);
    const b = await body(c);
    const extra = typeof b.extra === "string" ? b.extra : "";
    if (extra.length > AI_OPTION_LIMITS.extra) throw new UserError(`The further fields are too long. Keep them under ${AI_OPTION_LIMITS.extra} letters.`);
    const problem = readExtra(extra).problem;
    if (problem) throw new UserError(`The further fields can't be used. ${problem}`);
    const options = cleanAiOptions(b);
    appDb.setAiOptions(job, hasAiOptions(options) ? options : null);
    return c.json({ jobs: aiSwitches() });
  });

  hono.delete("/api/ai-switches/:job", (c) => {
    const job = c.req.param("job");
    if (!isAiJob(job)) throw new UserError("That job doesn't exist.", 404);
    appDb.setAiOptions(job, null);
    return c.json({ jobs: aiSwitches() });
  });

  hono.delete("/api/ai-switches", (c) => {
    appDb.clearAiOptions();
    return c.json({ jobs: aiSwitches() });
  });

  // presets: ways of writing that a world can be set to

  const presetInput = (b: Body): PresetInput => {
    const preset = cleanPreset(b);
    if (!preset.name) throw new UserError("Give the preset a name.");
    return preset;
  };

  hono.post("/api/presets", async (c) => {
    const made = appDb.savePreset(null, presetInput(await body(c)));
    if (!made) throw new UserError("There are as many presets as Cerberus keeps. Remove one first.");
    return c.json({ ...state(), madeId: made.id });
  });

  hono.put("/api/presets/:id", async (c) => {
    const id = c.req.param("id");
    if (id.startsWith("builtin:")) throw new UserError("That preset came with Cerberus and can't be changed. Make a copy and change the copy.");
    if (!appDb.savePreset(id, presetInput(await body(c)))) throw new UserError("That preset doesn't exist.", 404);
    return c.json(state());
  });

  hono.delete("/api/presets/:id", (c) => {
    const id = c.req.param("id");
    if (id.startsWith("builtin:")) throw new UserError("That preset came with Cerberus and can't be removed.");
    appDb.deletePreset(id);
    return c.json(state());
  });

  hono.put("/api/note-taker", async (c) => {
    const b = await body(c);
    const connectionId = b.connectionId === null || b.connectionId === undefined ? null : int(b, "connectionId");
    if (connectionId !== null && !appDb.getConnection(connectionId)) {
      throw new UserError("That connection doesn't exist.", 404);
    }
    const job: NoteTakerJob = {
      enabled: b.enabled !== false,
      connectionId,
      model: str(b, "model", 200).trim(),
      effort: oneOf(b, "effort", EFFORTS, "low"),
    };
    appDb.setNoteTaker(job);
    return c.json(state());
  });

  /** Which AI Sibyl is. She has no switch: nothing asks her anything but the player. */
  hono.put("/api/sibyl", async (c) => {
    const b = await body(c);
    const connectionId = b.connectionId === null || b.connectionId === undefined ? null : int(b, "connectionId");
    if (connectionId !== null && !appDb.getConnection(connectionId)) throw new UserError("That connection doesn't exist.", 404);
    appDb.setSibyl({ connectionId, model: str(b, "model", 200).trim(), effort: oneOf(b, "effort", EFFORTS, "medium") });
    return c.json(state());
  });

  /** Whether a world's page offers material to start from. On until switched off: nothing asks an AI until Suggest is pressed. */
  hono.put("/api/seeds", async (c) => {
    const b = await body(c);
    setSeeds(appDb, b.on === true);
    return c.json(state());
  });

  /** Relationships: whether who is what to whom is kept from what stories show. On unless switched off. */
  hono.put("/api/links", async (c) => {
    const b = await body(c);
    setLinks(appDb, b.on === true);
    return c.json(state());
  });

  /** Inventory: whether what people have on them is kept from what stories show. A switch of its own, which works with the one above off. */
  hono.put("/api/inventory", async (c) => {
    const b = await body(c);
    setThings(appDb, b.on === true);
    return c.json(state());
  });

  /** Whether how people get on is kept after each scene, and how far a number moves for one. */
  hono.put("/api/between", async (c) => {
    const b = await body(c);
    setBetween(appDb, { ...(typeof b.on === "boolean" ? { on: b.on } : {}), ...(typeof b.step === "number" ? { step: b.step } : {}) });
    return c.json(state());
  });

  /** Whether people the narrator makes up are kept as people of the world. On unless switched off. */
  hono.put("/api/newcomers", async (c) => {
    const b = await body(c);
    setNewcomers(appDb, b.on === true);
    return c.json(state());
  });

  /** Whether places a story makes up are kept as places of the world. On unless switched off. Asked for along with the links, so it rests without them. */
  hono.put("/api/new-places", async (c) => {
    const b = await body(c);
    setNewPlaces(appDb, b.on === true);
    return c.json(state());
  });

  /** Whether the narrator is told what people could have heard of the player's character. Off until switched on. No AI is asked for it. */
  hono.put("/api/word", async (c) => {
    const b = await body(c);
    setWord(appDb, b.on === true);
    return c.json(state());
  });

  /** Whether the people of a world can have a day of their own. Off until switched on. Nothing asks an AI but the button that writes days. */
  hono.put("/api/days", async (c) => {
    const b = await body(c);
    setDays(appDb, b.on === true);
    return c.json(state());
  });

  /** Fresh material: worn phrases cut from what the narrator rereads, and each person's own ways dealt out. Both off until switched on. */
  hono.put("/api/fresh", async (c) => {
    const b = await body(c);
    setFresh(appDb, { ...(typeof b.trim === "boolean" ? { trim: b.trim } : {}), ...(typeof b.stock === "boolean" ? { stock: b.stock } : {}) });
    return c.json(state());
  });

  /** Which AI keeps the tracker up to date, and whether it does. */
  hono.put("/api/tracker", async (c) => {
    const b = await body(c);
    const connectionId = b.connectionId === null || b.connectionId === undefined ? null : int(b, "connectionId");
    if (connectionId !== null && !appDb.getConnection(connectionId)) {
      throw new UserError("That connection doesn't exist.", 404);
    }
    appDb.setTracker({
      enabled: b.enabled !== false,
      connectionId,
      model: str(b, "model", 200).trim(),
      effort: oneOf(b, "effort", EFFORTS, "low"),
      // Left out, it stays as it was: an older page that knows nothing of it must not switch it off.
      history: typeof b.history === "boolean" ? b.history : appDb.getTracker().history === true,
    });
    return c.json(state());
  });

  // Search by meaning: a small model that finds memory notes by what they
  // mean, behind the word search. How it stands is asked for by itself,
  // because it changes while a model is being fetched.
  hono.get("/api/meaning", async (c) => c.json(await play.meaning.status()));

  hono.put("/api/meaning", async (c) => {
    const b = await body(c);
    const connectionId = b.connectionId === null || b.connectionId === undefined ? null : int(b, "connectionId");
    if (connectionId !== null && !appDb.getConnection(connectionId)) {
      throw new UserError("That connection doesn't exist.", 404);
    }
    const before = appDb.getMeaning();
    const job: MeaningJob = {
      enabled: b.enabled === true,
      engine: oneOf(b, "engine", ["builtin", "connection"] as const, before.engine),
      builtinModel: b.builtinModel === undefined ? before.builtinModel : str(b, "builtinModel", 200).trim(),
      connectionId,
      connectionModel: str(b, "connectionModel", 200).trim(),
    };
    appDb.setMeaning(job);
    return c.json(await play.meaning.status());
  });

  /** Fetch a built-in model's files. Only when asked. */
  hono.post(
    "/api/meaning/download",
    async (c) => {
      const b = await body(c);
      try {
        play.meaning.startDownload(str(b, "model", 200));
      } catch (err) {
        if (err instanceof MeaningError) throw new UserError(err.message);
        throw err;
      }
      return c.json(await play.meaning.status());
    },
  );

  /** Which AI thinks for Evil or for Chaos. */
  hono.put("/api/heads/:head", async (c) => {
    const head = c.req.param("head");
    if (head !== "evil" && head !== "chaos") throw new UserError("That address doesn't exist.", 404);
    const b = await body(c);
    const connectionId = b.connectionId === null || b.connectionId === undefined ? null : int(b, "connectionId");
    if (connectionId !== null && !appDb.getConnection(connectionId)) {
      throw new UserError("That connection doesn't exist.", 404);
    }
    appDb.setHead(head, { enabled: b.enabled !== false, connectionId, model: str(b, "model", 200).trim(), effort: oneOf(b, "effort", EFFORTS, "medium") });
    return c.json(state());
  });

  /** Whether a story can have a mystery whose answer is settled first. Off until switched on. */
  hono.put("/api/truth", async (c) => {
    setTruth(appDb, (await body(c)).on === true);
    return c.json(state());
  });

  /** Whether the play screen offers ideas for what to do next. Off until switched on. */
  hono.put("/api/ideas", async (c) => {
    const b = await body(c);
    setSuggest(appDb, b.on === true);
    return c.json(state());
  });

  /** Whether a story keeps the turns you leave when you Undo and play on differently. Off until switched on. */
  hono.put("/api/tellings", async (c) => {
    const b = await body(c);
    setTellings(appDb, b.on === true);
    return c.json(state());
  });

  /** How a story is drawn. Only what is sent changes. */
  hono.put("/api/storylook", async (c) => {
    const b = await body(c);
    const was = cleanStoryLook(appDb.getSetting<unknown>("storyLook", null));
    appDb.setSetting("storyLook", {
      chat: b.chat === undefined ? was.chat : oneOf(b, "chat", CHAT_LOOKS, was.chat),
      cast: typeof b.cast === "boolean" ? b.cast : was.cast,
      scene: b.scene === undefined ? was.scene : oneOf(b, "scene", SCENES, was.scene),
    });
    return c.json(state());
  });

  /** How the narrator thinks, and whether it is shown. Only what is sent changes. */
  hono.put("/api/thinking", async (c) => {
    const b = await body(c);
    const was = getThinking(appDb);
    const mark = (key: "start" | "end"): string => (b[key] === undefined ? was[key] : str(b, key, MARK_MAX));
    setThinking(appDb, {
      show: typeof b.show === "boolean" ? b.show : was.show,
      open: typeof b.open === "boolean" ? b.open : was.open,
      start: mark("start"),
      end: mark("end"),
    });
    if (b.effort !== undefined) appDb.setNarrator({ ...appDb.getNarrator(), effort: oneOf(b, "effort", EFFORTS, "medium") });
    if (b.ask !== undefined || b.sendEffort !== undefined) {
      const o = cleanAiOptions(appDb.getAiOptions().narrator);
      if (b.ask !== undefined) o.thinking = oneOf(b, "ask", ["", "adaptive", "off"] as const, "");
      if (b.sendEffort !== undefined) o.sendEffort = b.sendEffort === true;
      appDb.setAiOptions("narrator", hasAiOptions(o) ? o : null);
      aiSwitches();
    }
    return c.json(state());
  });

  /** Whether a story opened after hours away says where it was left. Off until switched on. */
  hono.put("/api/leftoff", async (c) => {
    const b = await body(c);
    setLeftOff(appDb, b.on === true);
    return c.json(state());
  });

  /** Which AI plays the pretend player of a second story. */
  hono.put("/api/pretend", async (c) => {
    const b = await body(c);
    const connectionId = b.connectionId === null || b.connectionId === undefined ? null : int(b, "connectionId");
    if (connectionId !== null && !appDb.getConnection(connectionId)) {
      throw new UserError("That connection doesn't exist.", 404);
    }
    appDb.setPretend({ enabled: b.enabled !== false, connectionId, model: str(b, "model", 200).trim(), effort: oneOf(b, "effort", EFFORTS, "low") });
    return c.json(state());
  });

  /** The numbers the heads run on. Only what is sent changes, and every number is kept inside its limits. */
  hono.put("/api/heads", async (c) => {
    const b = await body(c);
    const change: Partial<HeadsTuning> = {};
    if (typeof b.on === "boolean") change.on = b.on;
    if (typeof b.bargains === "boolean") setBargains(appDb, b.bargains);
    for (const key of Object.keys(TUNING_LIMITS) as (keyof typeof TUNING_LIMITS)[]) {
      if (typeof b[key] === "number" && Number.isFinite(b[key])) change[key] = b[key];
    }
    appDb.setTuning(change);
    return c.json(state());
  });

  // the look
  //
  // Which theme is on, and the themes made here, are saved on the PC, and any
  // device that is signed in may change them: a theme holds colours, sizes
  // and the name of a typeface, and every one is read and checked before it
  // is kept (src/shared/themes.ts), wherever it came from.

  hono.put("/api/look", async (c) => {
    look.choose(str(await body(c), "chosen", 60));
    return c.json(state());
  });

  /** Keep a theme: one made on the screen (`theme`), or the text of a theme's file (`file`). */
  hono.post("/api/look/themes", async (c) => {
    const b = await body(c);
    const kept = typeof b.file === "string" ? look.bringIn(str(b, "file", THEME_FILE_MAX)) : look.save(b.theme);
    if (b.choose === true) look.choose(kept.id);
    return c.json({ id: kept.id, app: state() });
  });

  hono.delete("/api/look/themes/:theme", (c) => {
    look.remove(c.req.param("theme") ?? "");
    return c.json(state());
  });

  /** Any theme as a file, to keep or to give to someone. */
  hono.get("/api/look/themes/:theme/file", (c) => {
    const { theme, file } = look.file(c.req.param("theme") ?? "");
    // The name in the header is plain letters only; the full name rides beside it for browsers that read it.
    const name = themeFileName(theme);
    const plain = name.replace(/[^A-Za-z0-9._-]/g, "-");
    return c.body(`${JSON.stringify(file, null, 2)}\n`, 200, {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "no-store",
    });
  });

  // worlds

  const fullWorld = (w: WorldDb): WorldDetail => ({
    id: w.id,
    ...w.getWorldInput(),
    people: w.listPeople(),
    places: w.allPlaces(),
    stories: w.listStories(),
    deleted: w.listDeleted(),
    suggestedStory: parseJson<SuggestedStory>(w.getMeta("suggested_story") || null),
    intros: listIntros(w),
    startsAt: newStoryClock(w),
    now: worldStands(w),
    kept: keptOf(w),
    byBook: bookSetting(w).mode !== "off",
  });

  hono.get("/api/worlds", (c) => {
    const { worlds: readable, unreadable } = worlds.list();
    const shut: UnreadableWorld[] = unreadable.map((lost) => {
      const last = deps.backups?.backups.lastOf(lost);
      return { id: lost, name: last?.name ?? lost, backedUpAt: last?.at ?? null };
    });
    return c.json({ worlds: readable, unreadable: shut, notBrought: worlds.notBrought.map((w) => w.id) });
  });

  /** The worlds Cerberus comes with, for whoever is choosing one. Nothing in the answer gives anything away. */
  hono.get("/api/starters", (c) => c.json({ starters: STARTERS.map(starterInfo) }));

  /**
   * A new world: one of the starters (`starter` is its id), or an empty
   * one with a name. `kept` puts a starter's plots, hidden
   * things and talk in sealed, so the story can surprise whoever plays it.
   */
  hono.post("/api/worlds", async (c) => {
    const b = await body(c);
    let w: WorldDb;
    if (b.starter !== undefined && b.starter !== false) {
      const starter = starterOf(b.starter);
      if (!starter) throw new UserError("Cerberus has no starter world of that name.", 404);
      w = worlds.create(starter.world, { seed: (world) => seedStarter(world, starter, { kept: b.kept === true }) });
    } else {
      w = worlds.create(worldInput(b));
    }
    // It starts out set as another world is, if one was named.
    const like = typeof b.settingsFrom === "string" ? worlds.get(b.settingsFrom) : undefined;
    if (like) appDb.giveSettings(w, appDb.settingsOf(like));
    // Whoever has a world is past the first launch.
    welcome.finish();
    return c.json(fullWorld(w));
  });

  /** "Skip all of this" on the first launch: the player goes straight to the list of worlds. */
  hono.post("/api/welcome/skip", (c) => {
    welcome.skip();
    return c.json(state());
  });

  /** Bring a world back from a backup file. It arrives as a new world; nothing is replaced. */
  hono.post("/api/worlds/restore", async (c) => {
    const declared = Number(c.req.header("content-length") ?? 0);
    if (declared > MAX_BACKUP_BYTES) throw new UserError("That file is too large to be a world backup.", 413);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.length > MAX_BACKUP_BYTES) throw new UserError("That file is too large to be a world backup.", 413);
    try {
      const restored = worlds.restore(bytes);
      welcome.finish();
      return c.json(fullWorld(restored));
    } catch (err) {
      if (err instanceof BackupError) throw new UserError(err.message);
      throw err;
    }
  });

  hono.get("/api/worlds/:world", (c) => c.json(fullWorld(world(c))));

  /** Has this world set as another one is. Its own settings go; nothing else of it changes. */
  hono.post("/api/worlds/:world/settings/copy", async (c) => {
    const w = world(c);
    const from = worlds.get(str(await body(c), "from", 200));
    if (!from) throw new UserError("That world doesn't exist.", 404);
    if (from.id !== w.id) appDb.giveSettings(w, appDb.settingsOf(from));
    return c.json(state());
  });

  /** The whole world as one file, to keep somewhere safe. */
  hono.get("/api/worlds/:world/backup", (c) => {
    const backup = worlds.backup(world(c).id);
    if (!backup) throw new UserError("That world doesn't exist.", 404);
    return c.body(backup.bytes as Uint8Array<ArrayBuffer>, 200, {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${backup.name}"`,
      "content-length": String(backup.bytes.length),
      "cache-control": "no-store",
    });
  });

  hono.put("/api/worlds/:world", async (c) => {
    const w = world(c);
    w.setWorldInput(worldInput(await body(c)));
    return c.json(fullWorld(w));
  });

  hono.post("/api/worlds/:world/people", async (c) => {
    const w = world(c);
    const person = w.createPerson(personInput(await body(c)));
    return c.json({ person, world: fullWorld(w) });
  });

  hono.put("/api/worlds/:world/people/:id", async (c) => {
    const w = world(c);
    const input = personInput(await body(c));
    const was = w.getPerson(id(c, "id"));
    // An enemy out of a fight who is given a name or a line of their own is somebody now, and is listed with everyone else.
    if (was && isOnlyEnemy(was) && (input.name.trim() !== was.name || input.summary.trim() !== was.summary)) input.privateNotes = keptNote(input.privateNotes);
    if (!w.updatePerson(id(c, "id"), input)) throw new UserError("That person doesn't exist.", 404);
    return c.json(fullWorld(w));
  });

  // The days of a world's people: read, written by hand one person at a time, or written by the AI to be looked over.
  hono.get("/api/worlds/:world/days", (c) => c.json(daysView(world(c), getDays(appDb))));

  hono.put("/api/worlds/:world/days/:id", async (c) => {
    const w = world(c);
    const b = await body(c);
    setDay(w, id(c, "id"), { lines: b.lines, paused: b.paused });
    return c.json(daysView(w, getDays(appDb)));
  });

  /** One request to the note-taker's AI for everyone ticked. It saves nothing. */
  hono.post("/api/worlds/:world/days/write", async (c) => {
    const b = await body(c);
    return c.json(await suggestDays(appDb, world(c), b.people, c.req.raw.signal));
  });

  // A person's own ways of showing a moment: read, typed by hand, or written again by the AI.
  hono.get("/api/worlds/:world/people/:id/ways", (c) => {
    const w = world(c);
    if (!w.getPerson(id(c, "id"))) throw new UserError("That person doesn't exist.", 404);
    return c.json(waysView(appDb, w, id(c, "id")));
  });

  hono.put("/api/worlds/:world/people/:id/ways", async (c) => {
    const w = world(c);
    if (!w.getPerson(id(c, "id"))) throw new UserError("That person doesn't exist.", 404);
    setWays(w, id(c, "id"), (await body(c)).ways);
    return c.json(waysView(appDb, w, id(c, "id")));
  });

  hono.post("/api/worlds/:world/people/:id/ways/write", async (c) => {
    const w = world(c);
    const person = w.getPerson(id(c, "id"));
    if (!person) throw new UserError("That person doesn't exist.", 404);
    if (!getFresh(appDb).stock) throw new UserError("Each person's own ways are switched off. Switch them on in Settings.", 409);
    const stock = await writeStock(appDb, w, person, c.req.raw.signal);
    if (!stock) throw new UserError("The AI wrote no ways that could be read. Try again.", 502);
    setStock(w, person.id, stock);
    return c.json(waysView(appDb, w, person.id));
  });

  // A person's picture, shown beside what they say. The screen makes it small
  // before it is sent. It has its own address so that people can be listed
  // without their pictures. Like everything else a world holds, a browser is
  // told not to keep it; the screen fetches each one once and holds on to it.
  hono.put("/api/worlds/:world/people/:id/picture", async (c) => {
    const w = world(c);
    const tooBig = "That picture is too large. Cerberus makes pictures smaller before saving them, so this one could not be read as a picture.";
    if (Number(c.req.header("content-length") ?? 0) > PICTURE_MAX_BYTES) throw new UserError(tooBig, 413);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.length > PICTURE_MAX_BYTES) throw new UserError(tooBig, 413);
    const kind = pictureKind(bytes);
    if (!kind) throw new UserError("That file is not a picture Cerberus can show. Use a PNG, a JPEG or a WebP.");
    if (w.setPicture(id(c, "id"), kind, bytes) === undefined) throw new UserError("That person doesn't exist.", 404);
    return c.json(fullWorld(w));
  });

  hono.get("/api/worlds/:world/people/:id/picture", (c) => {
    const picture = world(c).getPicture(id(c, "id"));
    // The kind is read from the bytes again: this world's file may have been made elsewhere.
    const kind = picture ? pictureKind(picture.bytes) : null;
    if (!picture || !kind) throw new UserError("That person has no picture.", 404);
    return c.body(picture.bytes as Uint8Array<ArrayBuffer>, 200, { "content-type": kind, "content-length": String(picture.bytes.length) });
  });

  hono.delete("/api/worlds/:world/people/:id/picture", (c) => {
    const w = world(c);
    w.clearPicture(id(c, "id"));
    return c.json(fullWorld(w));
  });

  /** Material to start this world from: one request to an AI, and nothing is saved. */
  hono.post("/api/worlds/:world/seeds", async (c) => {
    const b = await body(c);
    return c.json(await suggestSeeds(appDb, world(c), { line: b.line, starts: b.starts }, { signal: c.req.raw.signal }));
  });

  /** Adds what the player picked of it, and nothing else. */
  hono.post("/api/worlds/:world/seeds/keep", async (c) => {
    const w = world(c);
    const kept = keepSeeds(appDb, w, await body(c));
    return c.json({ kept, world: fullWorld(w) });
  });

  // The web of a world: who is what to whom, who has what, who died, and everything that happened to someone or somewhere.
  const webOf = (w: WorldDb) => webView(appDb, w);

  hono.get("/api/worlds/:world/web", (c) => c.json(webOf(world(c))));

  /** Works the links out from what is written about this world: one request to an AI. Nothing that is there is taken away. */
  hono.post("/api/worlds/:world/web/work-out", async (c) => {
    const w = world(c);
    const added = await workOut(appDb, w);
    return c.json({ added, web: webOf(w) });
  });

  hono.post("/api/worlds/:world/web/links", async (c) => {
    const w = world(c);
    linkByHand(w, await body(c));
    return c.json(webOf(w));
  });

  hono.put("/api/worlds/:world/web/links/:key", async (c) => {
    const w = world(c);
    const b = await body(c);
    mendBond(w, c.req.param("key"), { kind: b.kind, words: b.words, ended: b.ended });
    return c.json(webOf(w));
  });

  hono.delete("/api/worlds/:world/web/links/:key", (c) => {
    const w = world(c);
    removeBond(w, c.req.param("key"));
    return c.json(webOf(w));
  });

  hono.put("/api/worlds/:world/web/factions/:id", async (c) => {
    const w = world(c);
    changeFaction(w, id(c, "id"), await body(c));
    return c.json(webOf(w));
  });

  hono.delete("/api/worlds/:world/web/factions/:id", (c) => {
    const w = world(c);
    removeFaction(w, id(c, "id"));
    return c.json(webOf(w));
  });

  hono.delete("/api/worlds/:world/web/deaths/:id", (c) => {
    const w = world(c);
    removeDeath(w, id(c, "id"));
    return c.json(webOf(w));
  });

  /** Sets someone who has heard of a death on the way: a plot of their own. */
  hono.post("/api/worlds/:world/web/deaths/:id/plot", async (c) => {
    const w = world(c);
    revengePlot(w, id(c, "id"), int(await body(c), "personId"));
    return c.json(webOf(w));
  });

  hono.get("/api/worlds/:world/web/has", (c) => c.json({ links: whoHasNow(world(c), c.req.query("q") ?? "") }));
  hono.get("/api/worlds/:world/web/person/:id", (c) => c.json(personPast(world(c), id(c, "id"))));
  /** Places only the stories know: everywhere they have been that is not on the world's list, and what happened there. */
  hono.get("/api/worlds/:world/web/visited", (c) => {
    const at = c.req.query("at");
    return c.json(at ? visitedPast(world(c), at) : { places: visited(world(c)) });
  });
  hono.get("/api/worlds/:world/web/place/:id", (c) => c.json(placePast(world(c), id(c, "id"))));

  hono.post("/api/worlds/:world/places", async (c) => {
    const w = world(c);
    w.createPlace(placeInput(await body(c)));
    return c.json(fullWorld(w));
  });

  /** Makes places of the world of those ticked among where its stories have been. */
  hono.post("/api/worlds/:world/places/visited", async (c) => {
    const w = world(c);
    const b = await body(c);
    if (keepVisited(w, Array.isArray(b.names) ? b.names : []) === 0) throw new UserError("Tick at least one place first.");
    return c.json(fullWorld(w));
  });

  /** Works out which place is inside which: one request to an AI, after a copy of the world was kept. */
  const keepFirst = deps.backups ? (w: WorldDb): void => deps.backups!.backups.keep(w) : null;
  hono.post("/api/worlds/:world/places/work-out", async (c) => {
    const w = world(c);
    const { placed, made } = await placeWorld(appDb, w, keepFirst);
    return c.json({ placed, made, backup: keepFirst !== null, world: fullWorld(w) });
  });
  if (keepFirst) play.afterFirst = (w) => void placeOnce(appDb, w, keepFirst);

  hono.put("/api/worlds/:world/places/:id", async (c) => {
    const w = world(c);
    if (!w.updatePlace(id(c, "id"), placeInput(await body(c)))) throw new UserError("That place doesn't exist.", 404);
    return c.json(fullWorld(w));
  });

  // Deleting a world, a story, a person or a place, putting it back, and giving a story another title.
  if (deps.backups) {
    const { backups, dataDir } = deps.backups;
    backupRoutes(hono, { backups, app: appDb, dataDir, fullWorld, folder: async (c) => str(await body(c), "folder", 1000) });
  }
  deletingRoutes(hono, { worlds, play, forgetBackups: async (gone) => void (await Promise.all([deps.backups?.backups.forget(gone), deps.promptLog?.forget(gone)])), world, id, fullWorld, title: async (c) => str(await body(c), "title", 200) });
  storyFileRoutes(hono, { play, world, id });
  if (deps.extensions) extensionRoutes(hono, { app: appDb, store: deps.extensions, body, ...(deps.github ? { github: deps.github } : {}) });
  promptLogRoutes(hono, { log: deps.promptLog, app: appDb, worlds });

  // How long a story's replies took and what was sent for them, added up from what each request saved.
  usageRoutes(hono, { world, id });

  // memory

  const memoryView = (w: WorldDb): MemoryView => {
    // What a story nobody may read yet has noted is not shown.
    const sealed = w.sealedStoryIds();
    return {
      world: { id: w.id, name: w.getMeta("name") || w.id },
      // Notes from replies that were undone or swapped out are left out; removed ones are sent, to be shown on request.
      facts: w.memory.listFacts({ includeRemoved: true }).filter((f) => f.source === null || !sealed.has(f.source.storyId)),
      sceneNotes: w.memory.listSceneNotes().filter((n) => !sealed.has(n.storyId)),
      people: w.listPeople(),
      stories: w.listStories().map((s) => ({ id: s.id, title: s.title })),
    };
  };

  const fact = (c: Context, w: WorldDb) => {
    const f = w.memory.getFact(id(c, "fact"));
    if (!f || (f.source !== null && w.getStory(f.source.storyId)?.sealed === 1)) throw new UserError("That note doesn't exist.", 404);
    return f;
  };

  /** Names written in "about" that match someone in the world are linked to that person. */
  const peopleNamed = (w: WorldDb, names: string[]): number[] => {
    const byName = new Map(w.listPeople().map((p) => [p.name.trim().toLowerCase(), p.id]));
    return [...new Set(names.map((n) => byName.get(n.trim().toLowerCase())).filter((x): x is number => x !== undefined))];
  };
  const realPeople = (w: WorldDb, ids: number[]): number[] => [...new Set(ids)].filter((x) => w.getPerson(x) !== undefined);

  hono.get("/api/worlds/:world/memory", (c) => c.json(memoryView(world(c))));

  /**
   * For the search box on the Memory page: the notes that stand out as close
   * in meaning to what was typed, closest first. Empty when search by meaning
   * is off or has nothing to say. It only ever names notes this page may show.
   */
  hono.post("/api/worlds/:world/memory/alike", async (c) => {
    const w = world(c);
    const text = str(await body(c), "text", 2000).trim();
    const on = appDb.getMeaning().enabled;
    const closeness = on && text.length >= 3 ? await play.meaning.search(w, text) : null;
    if (!closeness) return c.json({ on, ids: [] } satisfies MemoryAlike);
    const among = new Map<number, number>();
    for (const f of memoryView(w).facts) {
      const near = closeness.get(f.id);
      if (near !== undefined) among.set(f.id, near);
    }
    return c.json({ on, ids: standingOut(among, new Set(), { lines: SEARCH_LINES, standsOut: MEANING_RULE.standsOut }) } satisfies MemoryAlike);
  });

  hono.post("/api/worlds/:world/memory", async (c) => {
    const w = world(c);
    const input = factInput(await body(c));
    const story = namedStory(w, input.storyId);
    const scene = story ? w.currentScene(story.id) : undefined;
    w.memory.addFact({
      storyId: story?.id ?? null,
      sceneId: scene?.id ?? null,
      runId: null,
      messageId: null,
      text: input.text,
      about: input.about,
      aboutIds: peopleNamed(w, input.about),
      knowerIds: realPeople(w, input.knowerIds),
      quote: "",
      since: input.since || (scene?.storyTime ?? ""),
      origin: "player",
      pinned: input.pinned === true,
      foundBy: input.foundBy ?? [],
      saidById: realPeople(w, input.saidById == null ? [] : [input.saidById])[0] ?? null,
    });
    return c.json(memoryView(w));
  });

  hono.put("/api/worlds/:world/memory/:fact", async (c) => {
    const w = world(c);
    const f = fact(c, w);
    const input = factInput(await body(c));
    w.memory.updateFact(f.id, {
      text: input.text,
      about: input.about,
      aboutIds: peopleNamed(w, input.about),
      knowerIds: realPeople(w, input.knowerIds),
      since: input.since,
      pinned: input.pinned === true,
      ...(input.foundBy !== undefined ? { foundBy: input.foundBy } : {}),
      ...(input.saidById !== undefined ? { saidById: realPeople(w, input.saidById === null ? [] : [input.saidById])[0] ?? null } : {}),
    });
    return c.json(memoryView(w));
  });

  hono.post("/api/worlds/:world/memory/:fact/pin", async (c) => {
    const w = world(c);
    w.memory.setPinned(fact(c, w).id, (await body(c)).pinned !== false);
    return c.json(memoryView(w));
  });

  hono.delete("/api/worlds/:world/memory/:fact", (c) => {
    const w = world(c);
    w.memory.removeFact(fact(c, w).id);
    return c.json(memoryView(w));
  });

  hono.post("/api/worlds/:world/memory/:fact/restore", (c) => {
    const w = world(c);
    w.memory.restoreFact(fact(c, w).id);
    return c.json(memoryView(w));
  });

  /** Mark a note as no longer true. It stays in the history. */
  hono.post("/api/worlds/:world/memory/:fact/end", async (c) => {
    const w = world(c);
    const f = fact(c, w);
    const b = await body(c);
    if (f.ended) throw new UserError("That note is already marked as no longer true.");
    w.memory.endFact({
      factId: f.id,
      runId: null,
      messageId: null,
      // Said by whoever ends it, or else worked out: the clock of the note's own story, or where the world stands.
      until: b.until === undefined ? ((f.source ? w.currentScene(f.source.storyId)?.storyTime : undefined) ?? worldStands(w)) : str(b, "until", 80),
      reason: str(b, "reason", 300),
      quote: "",
      origin: "player",
    });
    return c.json(memoryView(w));
  });

  hono.post("/api/worlds/:world/memory/:fact/reopen", (c) => {
    const w = world(c);
    w.memory.reopenFact(fact(c, w).id);
    return c.json(memoryView(w));
  });

  /** Rewrite the account of a finished scene by hand. */
  hono.put("/api/worlds/:world/scenes/:scene/account", async (c) => {
    const w = world(c);
    const scene = w.getScene(id(c, "scene"));
    if (!scene || scene.status !== "ended" || w.sealedStoryIds().has(w.sceneStoryId(scene.id) ?? 0)) throw new UserError("Only a finished scene has an account.", 404);
    const text = str(await body(c), "text", 6000).trim();
    if (!text) throw new UserError("An account can't be empty. Without one, the whole scene would be forgotten.");
    w.memory.setSceneNote(scene.id, text, { runId: null, edited: true });
    return c.json(memoryView(w));
  });

  // stories

  // conditions
  //
  // Everything read here comes through the open door, so a sealed condition can
  // be given by hand but never read back, ended or counted from the screen.

  const RANKS: readonly ConditionRank[] = ["body", "danger", "drive", "feeling", "always"];
  const SEEN: readonly Seen[] = ["open", "hidden", "sealed"];

  const conditionInput = (b: Body): ConditionInput => {
    const strength = int(b, "strength", 2);
    return {
      name: str(b, "name", 80),
      rank: oneOf(b, "rank", RANKS, "feeling"),
      must: str(b, "must", 400),
      cant: str(b, "cant", 400),
      endsWhen: str(b, "endsWhen", 400),
      changes: str(b, "changes", 400),
      cause: str(b, "cause", 600),
      target: str(b, "target", 300),
      how: str(b, "how", 400),
      strength: strength === 1 || strength === 3 ? strength : 2,
      seen: oneOf(b, "seen", SEEN, "open"),
      storyId: typeof b.storyId === "number" ? Math.trunc(b.storyId) : null,
    };
  };

  /** The story clock right now, if a story is being played. */
  const clockOf = (w: WorldDb, storyId: number | null | undefined): string => {
    const story = namedStory(w, storyId);
    return story ? (w.currentScene(story.id)?.storyTime ?? "") : "";
  };

  hono.get("/api/worlds/:world/conditions", (c) => {
    const w = world(c);
    return c.json({ conditions: listConditions(w.rules.open, { includeEnded: c.req.query("ended") === "1" }) });
  });

  // The cards a tag is given from: the set every world starts with, or this world's own list once it has changed one.
  hono.get("/api/worlds/:world/tags", (c) => c.json(tagCardsView(world(c))));

  hono.put("/api/worlds/:world/tags", async (c) => {
    const w = world(c);
    return c.json(setTagCards(w, (await body(c)).cards));
  });

  hono.delete("/api/worlds/:world/tags", (c) => c.json(resetTagCards(world(c))));

  hono.post("/api/worlds/:world/people/:id/conditions", async (c) => {
    const w = world(c);
    const sent = conditionInput(await body(c));
    // Given in a story the screen may see, or in none.
    const input = { ...sent, storyId: namedStory(w, sent.storyId)?.id ?? null };
    // By the rule book, in a world played Full: a condition someone has Immunity to is not given them.
    const immune = cardRefused(w, input.storyId, id(c, "id"), input.name);
    if (immune) throw new UserError(immune, 409);
    giveCondition(w, input, { personId: id(c, "id"), origin: "player", since: clockOf(w, input.storyId) });
    return c.json({ conditions: listConditions(w.rules.open) });
  });

  hono.post("/api/worlds/:world/conditions/:id/end", async (c) => {
    const w = world(c);
    const b = await body(c);
    const storyId = typeof b.storyId === "number" ? Math.trunc(b.storyId) : null;
    const ended = endCondition(w.rules.open, id(c, "id"), {
      reason: str(b, "reason", 400).trim() || "Ended by hand.",
      quote: "",
      until: clockOf(w, storyId),
      origin: "player",
    });
    if (!ended) throw new UserError("That condition doesn't exist, or has already ended.", 404);
    return c.json({ conditions: listConditions(w.rules.open) });
  });

  hono.delete("/api/worlds/:world/conditions/:id", (c) => {
    const w = world(c);
    if (!removeCondition(w.rules.open, id(c, "id"))) throw new UserError("That condition doesn't exist.", 404);
    return c.json({ conditions: listConditions(w.rules.open) });
  });

  // phases
  //
  // The same rule: read through the open door only. Phases written by hand
  // replace a sealed set without saying that one was there.

  const arcsOf = (w: WorldDb) => ({ arcs: listArcs(w, w.rules.open).map(toArc) });

  const phasesInput = (b: Body): PhaseCard[] => {
    const list = Array.isArray(b.phases) ? b.phases : [];
    return list.slice(0, 12).map((item): PhaseCard => {
      const o = (item && typeof item === "object" ? item : {}) as Body;
      return {
        name: str(o, "name", 80),
        wants: str(o, "wants", 400),
        does: str(o, "does", 600),
        ifAsked: str(o, "ifAsked", 400),
        movesOnWhen: str(o, "movesOnWhen", 400),
      };
    });
  };

  hono.get("/api/worlds/:world/arcs", (c) => c.json(arcsOf(world(c))));

  // how someone gets on with the others

  hono.get("/api/worlds/:world/people/:id/between", (c) => c.json(betweenView(appDb, world(c), id(c, "id"))));

  hono.put("/api/worlds/:world/people/:id/between/:to", async (c) => {
    const w = world(c);
    const b = await body(c);
    setNumbers(w, id(c, "id"), id(c, "to"), { knows: b.knows as number | undefined, trust: b.trust as number | undefined, liking: b.liking as number | undefined });
    return c.json(betweenView(appDb, w, id(c, "id")));
  });

  hono.put("/api/worlds/:world/people/:id/manners", async (c) => {
    const w = world(c);
    setManners(w, id(c, "id"), (await body(c)) as Record<string, unknown>);
    return c.json(betweenView(appDb, w, id(c, "id")));
  });

  /** Three short versions written from their page: one request to an AI. Nothing is saved by it. */
  hono.post("/api/worlds/:world/people/:id/manners/write", async (c) => c.json(await draftManners(appDb, world(c), id(c, "id"))));

  hono.put("/api/worlds/:world/grudges/:id", async (c) => {
    const w = world(c);
    const b = await body(c);
    return c.json(betweenView(appDb, w, setGrudge(w, id(c, "id"), b.over === true)));
  });

  hono.put("/api/worlds/:world/people/:id/phases", async (c) => {
    const w = world(c);
    play.setPhases(w, id(c, "id"), phasesInput(await body(c)));
    return c.json(arcsOf(w));
  });

  hono.delete("/api/worlds/:world/people/:id/phases", (c) => {
    const w = world(c);
    play.removePhases(w, id(c, "id"));
    return c.json(arcsOf(w));
  });

  hono.post("/api/worlds/:world/stories/:story/arcs/:id/move", (c) => {
    const w = world(c);
    play.moveOn(w, id(c, "story"), id(c, "id"));
    return c.json(arcsOf(w));
  });

  hono.delete("/api/worlds/:world/arcs/:id/move", (c) => {
    const w = world(c);
    play.stayPut(w, id(c, "id"));
    return c.json(arcsOf(w));
  });

  // what people hide
  //
  // The same rule again: the open door only. What the app has sealed for a
  // person is not listed, not counted against the limit and not touched here.

  const coversOf = (w: WorldDb) => ({ covers: listCovers(w.rules.open, { includeOut: true }).map(toCover) });

  const coversInput = (b: Body): CoverInput[] => {
    const list = Array.isArray(b.covers) ? b.covers : [];
    return list.slice(0, 12).map((item): CoverInput => {
      const o = (item && typeof item === "object" ? item : {}) as Body;
      const card: CoverInput = {
        matter: str(o, "matter", 300),
        truth: str(o, "truth", 800),
        because: str(o, "because", 500),
        story: str(o, "story", 800),
        admits: str(o, "admits", 600),
        does: str(o, "does", 600),
        orElse: str(o, "orElse", 600),
      };
      if (typeof o.id === "number" && Number.isInteger(o.id)) card.id = o.id;
      // Left out, the things to find stay as they are. Sent, the list replaces them.
      if (Array.isArray(o.clues)) {
        card.clues = o.clues.slice(0, 24).map((raw): ClueInput => {
          const k = (raw && typeof raw === "object" ? raw : {}) as Body;
          const clue: ClueInput = { what: str(k, "what", 600), where: str(k, "where", 300), innocent: str(k, "innocent", 600), proof: k.proof === true };
          if (typeof k.id === "number" && Number.isInteger(k.id)) clue.id = k.id;
          // What a proof shows when it is found, and whether a thing comes by itself: kept as sent,
          // so that saving from the screen never takes away what the screen was given.
          if (k.comes === true) clue.comes = true;
          const holds = clue.proof ? str(k, "holds", 900) : "";
          if (holds) clue.holds = holds;
          return clue;
        });
      }
      return card;
    });
  };

  hono.get("/api/worlds/:world/covers", (c) => c.json(coversOf(world(c))));

  hono.put("/api/worlds/:world/people/:id/covers", async (c) => {
    const w = world(c);
    const b = await body(c);
    play.setCovers(w, id(c, "id"), coversInput(b), b.skill);
    return c.json(coversOf(w));
  });

  hono.delete("/api/worlds/:world/covers/:id", (c) => {
    const w = world(c);
    play.removeCover(w, id(c, "id"));
    return c.json(coversOf(w));
  });

  hono.post("/api/worlds/:world/stories/:story/covers/:id/out", async (c) => {
    const w = world(c);
    play.truthOut(w, id(c, "story"), id(c, "id"), str(await body(c), "reason", 300));
    return c.json(coversOf(w));
  });

  hono.delete("/api/worlds/:world/covers/:id/out", (c) => {
    const w = world(c);
    play.truthBackIn(w, id(c, "id"));
    return c.json(coversOf(w));
  });

  // a person as a file

  const personFile = (w: WorldDb, personId: number): { card: Record<string, unknown>; picture: boolean } => {
    const person = w.getPerson(personId);
    if (!person) throw new UserError("That person doesn't exist.", 404);
    const extras: PersonExtras = {};
    const manners = mannersOf(w, personId);
    if (Object.values(manners).some((m) => m.trim())) extras.manners = manners;
    // Only what is always true of them: a passing state belongs to the story it began in.
    const tags = listConditions(w.rules.open).filter((t) => t.personId === personId && t.rank === "always");
    if (tags.length > 0) extras.tags = tags.map(({ name, rank, must, cant, endsWhen, changes, cause, target, how, strength, seen }) => ({ name, rank, must, cant, endsWhen, changes, cause, target, how, strength, seen }));
    const phases = listArcs(w, w.rules.open).map(toArc).find((a) => a.personId === personId)?.phases;
    if (phases?.length) extras.phases = phases.map(({ name, wants, does, ifAsked, movesOnWhen }) => ({ name, wants, does, ifAsked, movesOnWhen }));
    const covers = listCovers(w.rules.open).map(toCover).filter((x) => x.personId === personId);
    if (covers.length > 0) {
      extras.skill = covers[0]!.skill;
      extras.covers = coversInput({ covers: covers.map(({ id: _id, clues, ...card }) => ({ ...card, clues: clues.map(({ id: _clue, ...clue }) => clue) })) });
    }
    return { card: cardOfPerson(person, extras), picture: person.picture !== "" };
  };

  /** One person as a file to hand on (shared/personfile.ts). The open door only, like everything here. */
  hono.get("/api/worlds/:world/people/:id/card", (c) => c.json(personFile(world(c), id(c, "id"))));

  /** What came with a person besides the boxes of their page. Anything that cannot be kept is said, and the rest still comes in. */
  hono.post("/api/worlds/:world/people/:id/card", async (c) => {
    const w = world(c);
    const who = id(c, "id");
    if (!w.getPerson(who)) throw new UserError("That person doesn't exist.", 404);
    const b = await body(c);
    const missed: string[] = [];
    const take = (what: string, keep: () => void): void => {
      try {
        keep();
      } catch (err) {
        if (!(err instanceof UserError)) throw err;
        missed.push(`${what}: ${err.message}`);
      }
    };
    if (b.manners && typeof b.manners === "object") take("How they are with strangers and friends", () => setManners(w, who, b.manners as Record<string, unknown>));
    for (const raw of Array.isArray(b.tags) ? b.tags.slice(0, 8) : []) {
      const tag = conditionInput((raw && typeof raw === "object" ? raw : {}) as Body);
      take(`The tag ${tag.name}`, () => void giveCondition(w, { ...tag, rank: "always", storyId: null }, { personId: who, origin: "player", since: "" }));
    }
    if (Array.isArray(b.phases) && b.phases.length > 0) take("Their phases", () => play.setPhases(w, who, phasesInput(b)));
    if (Array.isArray(b.covers) && b.covers.length > 0) take("What they hide", () => play.setCovers(w, who, coversInput(b), b.skill));
    return c.json({ missed });
  });

  // what is going round
  //
  // The open door again. A rumour the app made is not listed and not touched
  // here: all anyone sees of it is what someone says out loud in the story.

  const rumoursOf = (w: WorldDb) => ({ rumours: listRumours(w.rules.open).map(toRumour) });

  const rumourInput = (b: Body): RumourInput => ({
    about: str(b, "about", 300),
    text: str(b, "text", 600),
    truth: str(b, "truth", 800),
    sourceId: typeof b.sourceId === "number" && Number.isInteger(b.sourceId) ? b.sourceId : null,
    sourceKnows: b.sourceKnows === true,
    holderIds: Array.isArray(b.holderIds) ? b.holderIds.filter((x): x is number => typeof x === "number" && Number.isInteger(x)).slice(0, 50) : [],
  });

  hono.get("/api/worlds/:world/rumours", (c) => c.json(rumoursOf(world(c))));

  hono.post("/api/worlds/:world/rumours", async (c) => {
    const w = world(c);
    play.addRumour(w, rumourInput(await body(c)));
    return c.json(rumoursOf(w));
  });

  hono.put("/api/worlds/:world/rumours/:id", async (c) => {
    const w = world(c);
    play.changeRumour(w, id(c, "id"), rumourInput(await body(c)));
    return c.json(rumoursOf(w));
  });

  hono.delete("/api/worlds/:world/rumours/:id", (c) => {
    const w = world(c);
    play.removeRumour(w, id(c, "id"));
    return c.json(rumoursOf(w));
  });

  // What the heads work from: Knives written on people, and chance cards.

  const materialOf = (w: WorldDb): MaterialView => play.material(w);

  hono.get("/api/worlds/:world/material", (c) => c.json(materialOf(world(c))));

  hono.post("/api/worlds/:world/knives", async (c) => {
    const w = world(c);
    const b = await body(c);
    play.addBlade(w, { personId: b.personId, text: b.text });
    return c.json(materialOf(w));
  });

  hono.put("/api/worlds/:world/knives/:id", async (c) => {
    const w = world(c);
    play.changeBlade(w, id(c, "id"), { text: (await body(c)).text });
    return c.json(materialOf(w));
  });

  hono.delete("/api/worlds/:world/knives/:id", (c) => {
    const w = world(c);
    play.removeBlade(w, id(c, "id"));
    return c.json(materialOf(w));
  });

  hono.post("/api/worlds/:world/cards", async (c) => {
    const w = world(c);
    const b = await body(c);
    play.addCard(w, { luck: b.luck, text: b.text });
    return c.json(materialOf(w));
  });

  hono.put("/api/worlds/:world/cards/:id", async (c) => {
    const w = world(c);
    const b = await body(c);
    play.changeCard(w, id(c, "id"), { luck: b.luck, text: b.text });
    return c.json(materialOf(w));
  });

  hono.delete("/api/worlds/:world/cards/:id", (c) => {
    const w = world(c);
    play.removeCard(w, id(c, "id"));
    return c.json(materialOf(w));
  });

  hono.post("/api/worlds/:world/stories", async (c) => {
    const w = world(c);
    const b = await body(c);
    const sceneBody = b.scene && typeof b.scene === "object" ? (b.scene as Body) : {};
    const storyId = play.createStory(w, {
      title: str(b, "title", 200),
      playerId: int(b, "playerId"),
      scene: sceneInput(sceneBody),
      castIds: intList(b, "castIds"),
      // A whole intro can stand here, for the narrator to write its own beginning from.
      opening: str(b, "opening", INTRO_LIMITS.text),
      ...(b.introId === undefined || b.introId === null ? {} : { introId: int(b, "introId") }),
      bookIds: intList(b, "bookIds"),
    });
    // How everyone hangs together is worked out as the first story of a world begins, and never in its way.
    void workOutOnce(appDb, w).then(() => play.afterFirst?.(w));
    return c.json({ storyId });
  });

  const base = "/api/worlds/:world/stories/:story";

  hono.get(base, (c) => c.json(play.getState(world(c), id(c, "story"))));

  /** One thing done on a dungeon's map. */
  hono.post(`${base}/dungeon`, async (c) => {
    const w = world(c);
    const storyId = id(c, "story");
    const changed = (): void => play.nudge(w, storyId);
    dungeonDo(appDb, w, storyId, await body(c), { writing: () => play.isWriting(w, storyId), changed });
    changed();
    return c.json(play.getState(w, storyId));
  });

  /**
   * Only what changes from moment to moment: the reply being written, and a
   * number that moves whenever the saved story has changed. A screen that
   * cannot keep the stream below open asks this again and again instead.
   */
  hono.get(`${base}/live`, (c) => c.json(play.liveNow(world(c), id(c, "story"))));

  hono.get(`${base}/stream`, (c) => {
    const w = world(c);
    const storyId = id(c, "story");
    return streamSSE(c, async (stream) => {
      const queue: StreamEvent[] = [];
      let wake: (() => void) | null = null;
      let closed = false;
      const unsubscribe = play.subscribe(w, storyId, (e) => {
        queue.push(e);
        wake?.();
      });
      stream.onAbort(() => {
        closed = true;
        unsubscribe();
        wake?.();
      });
      try {
        while (!closed) {
          while (queue.length > 0 && !closed) {
            await stream.writeSSE({ data: JSON.stringify(queue.shift()) });
          }
          if (closed) break;
          let timer: NodeJS.Timeout | undefined;
          const timedOut = await new Promise<boolean>((resolve) => {
            wake = () => resolve(false);
            timer = setTimeout(() => resolve(true), 20_000);
          });
          clearTimeout(timer);
          wake = null;
          // A quiet line now and then stops anything in between from closing the stream.
          if (timedOut && !closed) await stream.writeSSE({ event: "ping", data: "" });
        }
      } finally {
        unsubscribe();
      }
    });
  });

  hono.post(`${base}/send`, async (c) => {
    const w = world(c);
    const b = await body(c);
    const said = { text: str(b, "text", 20_000), note: str(b, "note", 4000) };
    await play.prepare(w, id(c, "story"), { action: "send", ...said });
    play.send(w, id(c, "story"), { ...said, map: b.map === true });
    return c.json(play.getState(w, id(c, "story")));
  });

  // The line being written, kept so that it follows you from one device to the next.
  // It takes what a sent line takes, and answers only the copy kept, not the story.
  hono.put(`${base}/draft`, async (c) => {
    const b = await body(c);
    return c.json(play.keepDraft(world(c), id(c, "story"), { text: str(b, "text", 20_000), note: str(b, "note", 4000) }));
  });

  hono.post(`${base}/continue`, async (c) => {
    const w = world(c);
    const b = await body(c);
    const note = str(b, "note", 4000);
    await play.prepare(w, id(c, "story"), { action: "continue", note });
    play.continueStory(w, id(c, "story"), { note });
    return c.json(play.getState(w, id(c, "story")));
  });

  hono.post(`${base}/regenerate`, async (c) => {
    const w = world(c);
    await play.prepare(w, id(c, "story"), { action: "regenerate" });
    play.regenerate(w, id(c, "story"));
    return c.json(play.getState(w, id(c, "story")));
  });

  hono.post(`${base}/stop`, (c) => {
    play.stop(world(c), id(c, "story"));
    return c.json({ ok: true });
  });

  // `since` is the line a dungeon was gone into with: pressed on its map, Undo takes nothing off that stood before it.
  hono.post(`${base}/undo`, (c) => {
    const w = world(c);
    const asked = c.req.query("since");
    const since = asked === undefined ? undefined : Number(asked);
    if (since !== undefined && !(Number.isInteger(since) && since > 0)) throw new UserError("Say which line.");
    const restored = play.undo(w, id(c, "story"), since);
    return c.json({ restored, state: play.getState(w, id(c, "story")) });
  });

  // Deletes a line and everything below it.
  hono.post(`${base}/messages/:message/cut`, (c) => {
    const w = world(c);
    const restored = play.cutFrom(w, id(c, "story"), id(c, "message"));
    return c.json({ restored, state: play.getState(w, id(c, "story")) });
  });

  // Swaps the story over to a telling that was left. The one it is swapped from is kept in its place.
  hono.post(`${base}/telling`, async (c) => {
    const b = await body(c);
    const telling = Number(b.id);
    if (!Number.isInteger(telling) || telling < 0) throw new UserError("That telling doesn't exist.", 404);
    const w = world(c);
    play.swapTelling(w, id(c, "story"), telling);
    return c.json(play.getState(w, id(c, "story")));
  });

  // The way back from Undo. `line` is what Undo had handed to the line, so the screen can take it off again.
  hono.post(`${base}/redo`, (c) => {
    const w = world(c);
    const line = play.redo(w, id(c, "story"));
    return c.json({ line, state: play.getState(w, id(c, "story")) });
  });

  hono.put(`${base}/messages/:message`, async (c) => {
    const w = world(c);
    const b = await body(c);
    play.editMessage(w, id(c, "story"), id(c, "message"), str(b, "text", 40_000));
    return c.json(play.getState(w, id(c, "story")));
  });

  hono.post(`${base}/messages/:message/version`, async (c) => {
    const w = world(c);
    const b = await body(c);
    play.chooseVariant(w, id(c, "story"), id(c, "message"), int(b, "index"));
    return c.json(play.getState(w, id(c, "story")));
  });

  hono.get(`${base}/messages/:message/versions/:version/prompt`, async (c) =>
    c.json(await play.promptAsSent(world(c), id(c, "story"), id(c, "message"), id(c, "version"), deps.promptLog)),
  );

  hono.get(`${base}/messages/:message/versions/:version/thinking`, (c) =>
    c.json({ text: thoughtOf(world(c), id(c, "story"), id(c, "message"), id(c, "version")) }),
  );

  hono.put(`${base}/scene`, async (c) => {
    const w = world(c);
    play.updateScene(w, id(c, "story"), sceneInput(await body(c)));
    return c.json(play.getState(w, id(c, "story")));
  });

  hono.post(`${base}/scene/cast`, async (c) => {
    const w = world(c);
    const b = await body(c);
    play.setCast(w, id(c, "story"), { personId: int(b, "personId"), present: b.present !== false, state: str(b, "state", 200) });
    return c.json(play.getState(w, id(c, "story")));
  });

  // The tracker: lines written or fixed by hand, and the world view.

  hono.put(`${base}/track/line`, async (c) => {
    const w = world(c);
    const b = await body(c);
    play.setTrackLine(w, id(c, "story"), { line: str(b, "line", 40), text: str(b, "text", 400), ...(b.personId === undefined || b.personId === null ? {} : { personId: int(b, "personId") }) });
    return c.json(play.getState(w, id(c, "story")));
  });

  hono.put(`${base}/track/lock`, async (c) => {
    const w = world(c);
    const b = await body(c);
    play.setTrackLock(w, id(c, "story"), { what: str(b, "what", 40), locked: b.locked === true, ...(b.personId === undefined || b.personId === null ? {} : { personId: int(b, "personId") }) });
    return c.json(play.getState(w, id(c, "story")));
  });

  // The replies of the scene the tracker has not read: read them now, or stop reading them.
  hono.post(`${base}/track/behind`, (c) => {
    const w = world(c);
    play.readBehind(w, id(c, "story"));
    return c.json(play.getState(w, id(c, "story")));
  });

  hono.delete(`${base}/track/behind`, (c) => {
    const w = world(c);
    play.stopReadingBehind(w, id(c, "story"));
    return c.json(play.getState(w, id(c, "story")));
  });

  /** Who would be where at the hour the story has come to. */
  hono.get(`${base}/hour`, (c) => c.json(play.hour(world(c), id(c, "story"))));

  hono.get(`${base}/now`, (c) => c.json(play.worldNow(world(c), id(c, "story"))));
  /** How each person and place of this story came to be as they are. Empty while it is switched off. */
  hono.get(`${base}/track/history`, (c) => c.json(play.trackHistory(world(c), id(c, "story"))));

  hono.get("/api/worlds/:world/tracker-fields", (c) => c.json(play.trackerFields(world(c))));

  hono.put("/api/worlds/:world/tracker-fields", async (c) => {
    const b = await body(c);
    return c.json(play.setTrackerFields(world(c), b.fields));
  });

  hono.post(`${base}/scene/end`, async (c) => {
    const w = world(c);
    const b = await body(c);
    play.endScene(w, id(c, "story"), { scene: sceneInput(b), castIds: intList(b, "castIds") });
    return c.json(play.getState(w, id(c, "story")));
  });

  hono.post(`${base}/scene/stay`, (c) => {
    const w = world(c);
    play.stayInScene(w, id(c, "story"));
    return c.json(play.getState(w, id(c, "story")));
  });

  hono.post(`${base}/notes/retry`, (c) => {
    const w = world(c);
    play.retryNotes(w, id(c, "story"));
    return c.json(play.getState(w, id(c, "story")));
  });

  const mysteries = new MysteryMaker(appDb);
  /** The story's mystery as the player may know it. */
  const mystery = (c: Context): Response => c.json(mysteries.now(world(c), id(c, "story")));
  hono.get(`${base}/mystery`, mystery);

  /** Starts on thinking one up. It is not waited for. */
  hono.post(`${base}/mystery`, async (c) => {
    const w = world(c);
    const b = await body(c);
    play.getState(w, id(c, "story"));
    void mysteries.begin(w, id(c, "story"), b.about, bookSetting(w).mode !== "off");
    return mystery(c);
  });

  hono.post(`${base}/mystery/tell`, (c) => {
    tellMystery(world(c), id(c, "story"));
    return mystery(c);
  });

  /** Takes it out of the story, or stops the one being thought up. */
  hono.delete(`${base}/mystery`, (c) => {
    const w = world(c);
    if (mysteries.now(w, id(c, "story")).making) mysteries.stop(w, id(c, "story"));
    else removeMystery(w, id(c, "story"));
    return mystery(c);
  });

  /** Three ideas for what the player's character could do now. Nothing is sent or saved: the screen puts one on the line if the player picks it. */
  hono.post(`${base}/ideas`, async (c) => {
    const ideas = await suggestMoves(appDb, play, world(c), id(c, "story"), c.req.raw.signal);
    return c.json({ ideas });
  });

  hono.post(`${base}/dice`, async (c) => {
    const w = world(c);
    const b = await body(c);
    play.rollDice(w, id(c, "story"), { label: str(b, "label", 200), sides: int(b, "sides", 20), bonus: int(b, "bonus", 0) });
    return c.json(play.getState(w, id(c, "story")));
  });

  // What the player's character has been told, and the one read they may make of whoever said it.
  hono.get(`${base}/heard`, (c) => c.json({ heard: play.heard(world(c), id(c, "story")) }));

  hono.post(`${base}/heard/:fact/insight`, (c) => {
    const w = world(c);
    const read = play.insight(w, id(c, "story"), id(c, "fact"));
    return c.json({ read, heard: play.heard(w, id(c, "story")) });
  });

  // Quests: what is owed, promised and aimed for in a story. The list is a view
  // of the story's notes, so every route answers with the list as it now stands.
  const questsOf = (c: Context): QuestsView => {
    const w = world(c);
    const state = play.getState(w, id(c, "story"));
    return { world: state.world, story: state.story, people: state.people, quests: play.quests(w, id(c, "story")), asking: state.quests.asking };
  };

  hono.get(`${base}/quests`, (c) => c.json(questsOf(c)));

  hono.post(`${base}/quests`, async (c) => {
    const b = await body(c);
    play.addQuest(world(c), id(c, "story"), { kind: b.kind, text: b.text });
    return c.json(questsOf(c));
  });

  hono.put(`${base}/quests/:id`, async (c) => {
    const b = await body(c);
    play.changeQuest(world(c), id(c, "story"), id(c, "id"), { ...(b.kind !== undefined ? { kind: b.kind } : {}), ...(b.text !== undefined ? { text: b.text } : {}) });
    return c.json(questsOf(c));
  });

  hono.post(`${base}/quests/:id/close`, async (c) => {
    const b = await body(c);
    play.closeQuest(world(c), id(c, "story"), id(c, "id"), { how: b.how, note: b.note });
    return c.json(questsOf(c));
  });

  hono.post(`${base}/quests/:id/reopen`, (c) => {
    play.reopenQuest(world(c), id(c, "story"), id(c, "id"));
    return c.json(questsOf(c));
  });

  hono.delete(`${base}/quests/:id`, (c) => {
    play.dropQuest(world(c), id(c, "story"), id(c, "id"));
    return c.json(questsOf(c));
  });

  /** The answer to "the story shows this finished". Nothing is closed without a yes sent here. */
  hono.post(`${base}/quests/offers/:id`, async (c) => {
    const w = world(c);
    play.answerQuest(w, id(c, "story"), id(c, "id"), (await body(c)).yes === true);
    return c.json(play.getState(w, id(c, "story")));
  });

  // The heads, as one story sees them.

  /** Set by hand how tense a reply was, or how well it left things. Send no score to give it back to its reader. */
  for (const which of ["tension", "going"] as const) {
    hono.put(`${base}/${which}/:turn`, async (c) => {
      const w = world(c);
      const b = await body(c);
      play.fixScore(w, id(c, "story"), id(c, "turn"), which, typeof b.score === "number" ? b.score : null);
      return c.json(play.getState(w, id(c, "story")));
    });
  }

  /** Good, Stale or Too much, about something a head brought in. Send no verdict to take one back. */
  hono.post(`${base}/heads/events/:id/verdict`, async (c) => {
    const w = world(c);
    const b = await body(c);
    play.judgeHead(w, id(c, "story"), id(c, "id"), typeof b.verdict === "string" ? b.verdict : null);
    return c.json(play.getState(w, id(c, "story")));
  });

  /** Whether Evil may use something the story itself left hanging. */
  hono.post(`${base}/heads/earned/:id`, async (c) => {
    const w = world(c);
    play.answerEarned(w, id(c, "story"), id(c, "id"), (await body(c)).yes === true);
    return c.json(play.getState(w, id(c, "story")));
  });

  /** Evil's bargain: take the first or the second offer, or neither. Only an offer that was taken says what it costs. */
  hono.post(`${base}/bargain/:id`, async (c) => {
    const w = world(c);
    const { take } = await body(c);
    if (take !== 0 && take !== 1 && take !== null) throw new UserError("Say which of the two it is, or neither.");
    const struck = play.answerBargain(w, id(c, "story"), id(c, "id"), take);
    return c.json({ price: struck?.price ?? "", state: play.getState(w, id(c, "story")) });
  });

  // The world beyond the scene: what has happened, plots, and big changes.

  hono.get("/api/worlds/:world/moves", (c) => c.json(play.moves(world(c))));

  /** Add a line to the dated list by hand. */
  hono.post("/api/worlds/:world/happenings", async (c) => {
    const w = world(c);
    play.addHappening(w, await body(c));
    return c.json(play.moves(w));
  });

  hono.put("/api/worlds/:world/happenings/:id", async (c) => {
    const w = world(c);
    play.changeHappening(w, id(c, "id"), await body(c));
    return c.json(play.moves(w));
  });

  hono.delete("/api/worlds/:world/happenings/:id", (c) => {
    const w = world(c);
    play.removeHappening(w, id(c, "id"));
    return c.json(play.moves(w));
  });

  hono.post("/api/worlds/:world/plots", async (c) => {
    const w = world(c);
    play.addPlot(w, await body(c));
    return c.json(play.moves(w));
  });

  hono.put("/api/worlds/:world/plots/:id", async (c) => {
    const w = world(c);
    play.changePlot(w, id(c, "id"), await body(c));
    return c.json(play.moves(w));
  });

  hono.delete("/api/worlds/:world/plots/:id", (c) => {
    const w = world(c);
    play.removePlot(w, id(c, "id"));
    return c.json(play.moves(w));
  });

  /** Start a story that the app plays beside one of yours. */
  hono.post("/api/worlds/:world/second", async (c) => {
    const w = world(c);
    play.second.beginSimple(w, await body(c));
    return c.json(play.moves(w));
  });

  /** Carry on after it stopped on a problem. */
  hono.post("/api/worlds/:world/second/retry", (c) => {
    const w = world(c);
    play.second.retry(w);
    return c.json(play.moves(w));
  });

  /** Open everything it kept sealed. There is no way back. */
  hono.post("/api/worlds/:world/second/open", async (c) => {
    const w = world(c);
    const storyId = await play.second.open(w);
    return c.json({ ...play.moves(w), storyId });
  });

  /** The big changes that wait for an answer in this story, and what else has moved. */
  hono.get(`${base}/changes`, (c) => {
    const w = world(c);
    const storyId = id(c, "story");
    const view: ChangesPage = { world: { id: w.id, name: w.getMeta("name") || w.id }, story: { id: storyId, title: w.getStory(storyId)?.title ?? "" }, ...play.changes(w, storyId) };
    return c.json(view);
  });

  hono.post(`${base}/changes/:id`, async (c) => {
    const w = world(c);
    const b = await body(c);
    const storyId = id(c, "story");
    play.answerChange(w, storyId, id(c, "id"), b.choice, b.text);
    const view: ChangesPage = { world: { id: w.id, name: w.getMeta("name") || w.id }, story: { id: storyId, title: w.getStory(storyId)?.title ?? "" }, ...play.changes(w, storyId) };
    return c.json(view);
  });

  /** What the people of a story could have heard of its player's character. */
  hono.get(`${base}/word`, (c) => c.json(play.word(world(c), id(c, "story"))));

  hono.put(`${base}/word/:id`, async (c) => {
    const w = world(c);
    const b = await body(c);
    play.setWordSeen(w, id(c, "story"), id(c, "id"), b.seen);
    return c.json(play.word(w, id(c, "story")));
  });

  // The world's lorebooks have their addresses in a file of their own.
  loreRoutes(hono, { world, id, otherWorld: (worldId) => worlds.get(worldId), lore: play.lore });
  // Sibyl: the helper that suggests changes to a world, and the one place they are kept.
  sibylRoutes(hono, { world, sibyl: play.sibyl });
  chatRoutes(hono, { world, id, notes: play.notes, fullWorld });
  introRoutes(hono, { world, id, fullWorld });
  // Voices: reading a story aloud. Everything about them is in src/server/voice.
  voiceRoutes(hono, { app: appDb, play, builtin: deps.builtinVoice ?? new BuiltinVoice({ modelsDir: null }), outside, world, id });

  // Pictures drawn by ComfyUI. Everything about them is in src/server/pictures.
  pictureRoutes(hono, { app: appDb, play, world, id });

  hono.all("/api/*", (c) => c.json({ error: "That address doesn't exist." }, 404));

  // the screen itself

  if (deps.webDir && existsSync(join(deps.webDir, "index.html"))) {
    const webDir = deps.webDir;
    // The page is handed out already in the theme that is on, so it never shows
    // another look first. It is never kept by a browser: the theme may have changed.
    const page = (c: Context): Response => {
      c.header("Cache-Control", "no-store");
      return c.html(look.page(readFileSync(join(webDir, "index.html"), "utf8")));
    };
    hono.get("/", page);
    hono.get("/index.html", page);
    // What a phone is told when it installs Cerberus as an app. In the theme that is on, like the page.
    hono.get("/manifest.webmanifest", (c) => {
      c.header("Cache-Control", "no-store");
      return c.body(look.manifest(readFileSync(join(webDir, "manifest.webmanifest"), "utf8")), 200, { "content-type": "application/manifest+json; charset=utf-8" });
    });
    hono.use("/*", serveStatic({ root: relative(process.cwd(), webDir) || "." }));
    // Any other address is a page inside the app, which the screen works out itself.
    hono.get("/*", page);
  } else {
    hono.get("/", (c) =>
      c.text("Cerberus is running, but its screen has not been built yet. Run: npm run build"),
    );
  }

  return hono;
}
