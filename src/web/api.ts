// Every request the screen makes to the Cerberus server, in one place.

import { WORLD_HEADER } from "../shared/worldheader.ts";
import type { DungeonRequest } from "../shared/dungeon.ts";
import type { BetweenTuning, BetweenView, Manners, Numbers } from "../shared/between.ts";
import type { Bond, BondType, PastView, WebView } from "../shared/links.ts";
import type { OwnGround } from "../shared/rulebook-own-ground.ts";
import type { DayLineInput, DaysIdeas, DaysView, HourView } from "../shared/days.ts";
import type { WaysView } from "../shared/fresh.ts";
import type { SibylJob } from "../shared/sibyl.ts";
import type { SeedAnswer, SeedKeep, SeedKept } from "../shared/seeds.ts";
import type { AiOptions } from "../shared/aioptions.ts";
import type { PresetInput } from "../shared/presets.ts";
import type { DoorInfo, LoginResult, RemoteStatus } from "../shared/remote.ts";
import type { StoryLook } from "../shared/storylook.ts";
import type { LoggedRequest, LogView } from "../shared/promptlog.ts";
import type { ThinkingState } from "../shared/thinking.ts";
import type { ServicesView, WindowChoices } from "../shared/services.ts";
import type { BackupsInfo, KeyLockInfo } from "../shared/backups.ts";
import type { BranchCheck, UpdateView } from "../shared/update.ts";
import type {
  AppState,
  CastMember,
  ConnectionInput,
  ConnectionTestResult,
  DeletedWorld,
  FactInput,
  KeptDraft,
  LiveNow,
  MeaningJob,
  MeaningStatus,
  MemoryAlike,
  MemoryView,
  HeadJob,
  NarratorJob,
  NoteTakerJob,
  NewStoryInput,
  Person,
  PersonInput,
  PlaceInput,
  PlayState,
  PromptEdit,
  AiSwitches,
  PromptView,
  QuestsView,
  SceneInput,
  TrackerJob,
  WorldDetail,
  WorldInput,
  UnreadableWorld,
  WorldSummary,
  StarterInfo,
  TakenBack,
} from "../shared/types.ts";
import type { LineInput, LockInput, OwnField, TrackHistory, WorldNow } from "../shared/tracker.ts";
import type {
  Arc,
  Condition,
  ConditionInput,
  ConditionCard,
  Cover,
  CoverInput,
  HeadName,
  HeadVerdict,
  HeadsTuning,
  HeardLine,
  InsightRead,
  LiarSkill,
  Luck,
  MaterialView,
  PhaseCard,
  QuestEnd,
  QuestKind,
  Rumour,
  RumourInput,
  TagCardsView,
} from "../shared/rules.ts";
import type { StoryUsage } from "../shared/usage.ts";
import type { WordView } from "../shared/wordof.ts";
import type { ChangeChoice, ChangesPage, HappeningInput, HappeningSeen, PlotInput, PretendJob, PretendKind, WorldMoves } from "../shared/world.ts";
import type { Theme } from "../shared/themes.ts";
import type { RuleEntry, RuleEntryView, RuleHit, RuleKind, RuleSectionView, RulebookInfo } from "../shared/rulebook.ts";
import type { CheckInput, RulebookSetting, RulebookWorldView, Sheet } from "../shared/rulebook-play.ts";
import type { AttackRequest } from "../shared/rulebook-attack.ts";
import type { Goods, GoodsRequest } from "../shared/rulebook-goods.ts";
import type { FightRequest, Outcome } from "../shared/rulebook-fight.ts";
import type { WalkRequest } from "../shared/rulebook-board.ts";
import type { FilledAttack, FilledCast, Which } from "../shared/rulebook-whichblow.ts";
import type { WhichRoll } from "../shared/rulebook-whichroll.ts";
import type { OpponentsFilled, OpponentsRequest } from "../shared/rulebook-encounter.ts";
import type { InspireRequest } from "../shared/rulebook-inspire.ts";
import type { MendRequest } from "../shared/rulebook-mend.ts";
import type { RestRequest } from "../shared/rulebook-rest.ts";
import type { UseRequest } from "../shared/rulebook-classes.ts";
import type { GrabRequest } from "../shared/rulebook-grapple.ts";
import type { AnswerRequest } from "../shared/rulebook-answers.ts";
import type { ExperienceRequest, OwnSpeciesInput } from "../shared/rulebook-levels.ts";
import type { CastRequest } from "../shared/rulebook-spells.ts";
import type { Intro, IntroInput } from "../shared/stintro.ts";
import type { OwnSpell } from "../shared/rulebook-own-spell.ts";
import { haveWorldSpells, ownSection, withOwnEntries, withOwnListed } from "./rulebook/ownSpells.ts";
import type { SpellListed } from "../shared/rulebook-spell-list.ts";
import type { Extension, Found, Offered } from "../shared/extensions.ts";
import type { TruthNow } from "../shared/truth.ts";
import type { CoreId, CoreView } from "../shared/core.ts";
import type { PersonExtras } from "../shared/personfile.ts";
import type { HpRequest } from "../shared/rulebook-full.ts";

/** What is chosen to start a story the app plays by itself. */
export interface SecondInput {
  playerId: number;
  kind: PretendKind;
  goal: string;
  opening: string;
  followsStoryId: number;
  places: string[];
  turns: number;
}

/** A request that failed, with a sentence a person can read. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** Said by the server when a device has to sign in (again) before anything else. */
export const SIGN_IN_EVENT = "cerberus:sign-in";

let away = false;
/** Tell the request code that this screen is on another device than the PC, so it words things rightly. */
export function setAway(value: boolean): void {
  away = value;
}

/** True when this screen is on another device than the PC Cerberus runs on. */
export function isAway(): boolean {
  return away;
}

/** What to call the PC on this screen: "this PC" on the PC, and "the PC" on any other device. */
export function thePc(): string {
  return away ? "the PC" : "this PC";
}

/** Cloudflare's free tunnel turns away anything longer than this, before Cerberus is asked. */
const TUNNEL_LIMIT = "That file is too large for the link to this device: Cloudflare's tunnel takes up to 100 MB in one go. A larger one is brought in at the PC.";

/** The world whose settings are asked for and changed, kept for as long as this window is open. */
const SETTINGS_WORLD = "cerberus.settings.world";
// Read outside a browser too: some tests load a screen for one of its plain functions.
let settingsWorld = (typeof window === "undefined" ? null : window.sessionStorage.getItem(SETTINGS_WORLD)) ?? "";
const turned = new Set<(worldId: string) => void>();

export async function call<T>(method: string, path: string, body?: unknown, opts?: { outlive?: boolean }): Promise<T> {
  let res: Response;
  try {
    // A file goes as it is. Everything else goes as JSON.
    const file = body instanceof Blob;
    res = await fetch(path, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": file ? "application/octet-stream" : "application/json" }),
        // A request about a world names it in its address. Any other says whose settings it is about.
        ...(settingsWorld && !path.startsWith("/api/worlds") ? { [WORLD_HEADER]: settingsWorld } : {}),
      },
      body: body === undefined ? undefined : file ? body : JSON.stringify(body),
      // A request made as the page is put away is still sent.
      ...(opts?.outlive ? { keepalive: true } : {}),
    });
  } catch {
    throw new ApiError(
      away
        ? "Cerberus isn't answering. Check this device's connection, and that Cerberus is still running on the PC."
        : "Cerberus isn't answering. Check that its window is still open on this PC.",
      0,
    );
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // Not JSON: fall through to the generic message below.
  }
  if (res.status === 401 && json && typeof json === "object" && "signIn" in json) {
    window.dispatchEvent(new Event(SIGN_IN_EVENT));
  }
  if (!res.ok) {
    const message =
      json && typeof json === "object" && "error" in json && typeof json.error === "string"
        ? json.error
        : res.status === 413 && away
          ? TUNNEL_LIMIT
          : `Cerberus answered with an error (${res.status}).`;
    throw new ApiError(message, res.status);
  }
  return json as T;
}

/** The same request, for a page that keeps its own addresses beside it (lore/api.ts). */
export const request = call;

const worldPath = (worldId: string): string => `/api/worlds/${encodeURIComponent(worldId)}`;
const storyPath = (worldId: string, storyId: number): string => `${worldPath(worldId)}/stories/${storyId}`;

export const api = {
  state: () => call<AppState>("GET", "/api/state"),
  /** Each world has settings of its own. This is the world whose settings are shown and changed from here on. */
  settingsOf: (worldId: string): void => {
    if (worldId === settingsWorld) return;
    settingsWorld = worldId;
    window.sessionStorage.setItem(SETTINGS_WORLD, worldId);
    for (const tell of turned) tell(worldId);
  },
  settingsWorld: (): string => settingsWorld,
  onSettingsWorld: (tell: (worldId: string) => void): (() => void) => {
    turned.add(tell);
    return () => void turned.delete(tell);
  },
  /** Has a world set as another one is. */
  copySettings: (worldId: string, from: string) => call<AppState>("POST", `${worldPath(worldId)}/settings/copy`, { from }),

  // The door: which one this screen came in by, and signing in at the one for other devices.
  door: () => call<DoorInfo>("GET", "/api/door"),
  login: (password: string) => call<LoginResult>("POST", "/api/login", { password }),
  logout: () => call<{ ok: true }>("POST", "/api/logout", {}),

  // Playing from other devices.
  remote: () => call<RemoteStatus>("GET", "/api/remote"),
  suggestPassword: () => call<{ password: string }>("GET", "/api/remote/suggest"),
  setRemotePassword: (password: string, current = "") => call<RemoteStatus>("PUT", "/api/remote/password", { password, current }),
  remoteOn: () => call<RemoteStatus>("POST", "/api/remote/on", {}),
  remoteOff: () => call<RemoteStatus>("POST", "/api/remote/off", {}),
  remoteReopen: () => call<RemoteStatus>("POST", "/api/remote/reopen", {}),
  remoteTunnel: () => call<RemoteStatus>("POST", "/api/remote/tunnel", {}),
  /** Fetch Cloudflare's tunnel program. Answers at once; the status says how far it has got. */
  remoteProgram: () => call<RemoteStatus>("POST", "/api/remote/program", {}),
  /** Sign one device out, or every device when no id is given. */
  remoteSignOut: (id?: string) => call<RemoteStatus>("POST", "/api/remote/sign-out", id === undefined ? {} : { id }),

  // What runs in the background, and what closing the app window does.
  services: () => call<ServicesView>("GET", "/api/services"),
  setWindow: (choices: WindowChoices) => call<ServicesView>("PUT", "/api/window", choices),

  // Updating Cerberus itself.
  backups: () => call<BackupsInfo>("GET", "/api/backups"),
  backUpNow: () => call<BackupsInfo>("POST", "/api/backups/now", {}),
  secondPlace: (folder: string) => call<BackupsInfo>("PUT", "/api/backups/second", { folder }),
  bringBackup: (world: string, file: string) => call<WorldDetail>("POST", `/api/backups/${encodeURIComponent(world)}/${encodeURIComponent(file)}/restore`, {}),
  keyLock: () => call<KeyLockInfo>("GET", "/api/keys"),
  clearOlderKeys: () => call<KeyLockInfo>("POST", "/api/keys/clear-older", {}),
  update: () => call<UpdateView>("GET", "/api/update"),
  updateLook: () => call<UpdateView>("POST", "/api/update/look", {}),
  updateNow: () => call<UpdateView>("POST", "/api/update", {}),
  updateBranch: (branch: string) => call<BranchCheck>("POST", "/api/update/branch", { branch }),
  updateSwitch: (branch: string, anyway = false) => call<UpdateView>("POST", "/api/update/switch", anyway ? { branch, anyway } : { branch }),
  updateRestart: () => call<{ ok: true }>("POST", "/api/update/restart", {}),

  createConnection: (input: ConnectionInput) => call<AppState>("POST", "/api/connections", input),
  updateConnection: (id: number, input: ConnectionInput) => call<AppState>("PUT", `/api/connections/${id}`, input),
  deleteConnection: (id: number) => call<AppState>("DELETE", `/api/connections/${id}`),
  testConnection: (input: ConnectionInput & { id?: number; model?: string }) =>
    call<ConnectionTestResult>("POST", "/api/connections/test", input),
  models: (id: number) => call<{ models: string[] }>("GET", `/api/connections/${id}/models`),
  // The look: which theme is on, and the themes made on this PC.
  chooseTheme: (id: string) => call<AppState>("PUT", "/api/look", { chosen: id }),
  /** Keep a theme made on the screen. With the id of one that is already here, it takes that one's place. */
  saveTheme: (theme: Theme, choose: boolean) => call<{ id: string; app: AppState }>("POST", "/api/look/themes", { theme, choose }),
  /** Bring one in from the text of a theme's file. */
  bringInTheme: (file: string) => call<{ id: string; app: AppState }>("POST", "/api/look/themes", { file }),
  deleteTheme: (id: string) => call<AppState>("DELETE", `/api/look/themes/${encodeURIComponent(id)}`),
  themeFileUrl: (id: string) => `/api/look/themes/${encodeURIComponent(id)}/file`,
  setNarrator: (job: NarratorJob) => call<AppState>("PUT", "/api/narrator", job),
  setNoteTaker: (job: NoteTakerJob) => call<AppState>("PUT", "/api/note-taker", job),
  setTracker: (job: TrackerJob) => call<AppState>("PUT", "/api/tracker", job),
  prompts: () => call<{ prompts: PromptEdit[] }>("GET", "/api/prompts"),
  setPrompt: (id: string, text: string) => call<{ prompts: PromptEdit[] }>("PUT", `/api/prompts/${encodeURIComponent(id)}`, { text }),
  restorePrompt: (id: string) => call<{ prompts: PromptEdit[] }>("DELETE", `/api/prompts/${encodeURIComponent(id)}`),
  restoreAllPrompts: () => call<{ prompts: PromptEdit[] }>("DELETE", "/api/prompts"),
  aiSwitches: () => call<{ jobs: AiSwitches[] }>("GET", "/api/ai-switches"),
  setAiSwitches: (job: string, options: AiOptions) => call<{ jobs: AiSwitches[] }>("PUT", `/api/ai-switches/${encodeURIComponent(job)}`, options),
  restoreAiSwitches: (job: string) => call<{ jobs: AiSwitches[] }>("DELETE", `/api/ai-switches/${encodeURIComponent(job)}`),
  restoreAllAiSwitches: () => call<{ jobs: AiSwitches[] }>("DELETE", "/api/ai-switches"),
  createPreset: (input: PresetInput) => call<AppState>("POST", "/api/presets", input),
  updatePreset: (id: string, input: PresetInput) => call<AppState>("PUT", `/api/presets/${encodeURIComponent(id)}`, input),
  deletePreset: (id: string) => call<AppState>("DELETE", `/api/presets/${encodeURIComponent(id)}`),
  // Search by meaning. How it stands is asked for by itself, because it changes while a model is fetched.
  meaning: () => call<MeaningStatus>("GET", "/api/meaning"),
  setMeaning: (job: MeaningJob) => call<MeaningStatus>("PUT", "/api/meaning", job),
  downloadMeaning: (model: string) => call<MeaningStatus>("POST", "/api/meaning/download", { model }),
  /** Which notes are close in meaning to what was typed in the Memory page's search box. */
  memoryAlike: (worldId: string, text: string) => call<MemoryAlike>("POST", `/api/worlds/${worldId}/memory/alike`, { text }),
  setHead: (head: HeadName, job: HeadJob) => call<AppState>("PUT", `/api/heads/${head}`, job),
  setTruth: (on: boolean) => call<AppState>("PUT", "/api/truth", { on }),
  mystery: (worldId: string, storyId: number) => call<TruthNow>("GET", `${storyPath(worldId, storyId)}/mystery`),
  /** Starts on thinking one up. `about` is what the player would like, or "". */
  beginMystery: (worldId: string, storyId: number, about: string) => call<TruthNow>("POST", `${storyPath(worldId, storyId)}/mystery`, { about }),
  tellMystery: (worldId: string, storyId: number) => call<TruthNow>("POST", `${storyPath(worldId, storyId)}/mystery/tell`, {}),
  /** Takes it out, or stops the one being thought up. */
  dropMystery: (worldId: string, storyId: number) => call<TruthNow>("DELETE", `${storyPath(worldId, storyId)}/mystery`),
  setIdeas: (on: boolean) => call<AppState>("PUT", "/api/ideas", { on }),
  setKeepTellings: (on: boolean) => call<AppState>("PUT", "/api/tellings", { on }),
  /** Only what is sent changes. */
  setThinking: (change: Partial<Pick<ThinkingState, "show" | "open" | "start" | "end" | "effort" | "ask" | "sendEffort">>) => call<AppState>("PUT", "/api/thinking", change),
  setStoryLook: (change: Partial<StoryLook>) => call<AppState>("PUT", "/api/storylook", change),
  setLeftOff: (on: boolean) => call<AppState>("PUT", "/api/leftoff", { on }),
  setPretend: (job: PretendJob) => call<AppState>("PUT", "/api/pretend", job),
  /** Only what is sent changes. */
  setTuning: (change: Partial<HeadsTuning>) => call<AppState>("PUT", "/api/heads", change),

  worlds: () => call<{ worlds: WorldSummary[]; unreadable: UnreadableWorld[]; notBrought: string[] }>("GET", "/api/worlds"),
  world: (id: string) => call<WorldDetail>("GET", worldPath(id)),
  /** An empty world with a name, or one Cerberus comes with: `starter` is its id. `kept` puts its secrets in sealed. */
  createWorld: (input: (WorldInput | { starter: string; kept?: boolean }) & { settingsFrom?: string }) => call<WorldDetail>("POST", "/api/worlds", input),
  /** The worlds Cerberus comes with, to choose from. */
  starters: () => call<{ starters: StarterInfo[] }>("GET", "/api/starters"),
  /** "Skip all of this" on the first launch. */
  skipWelcome: () => call<AppState>("POST", "/api/welcome/skip", {}),
  updateWorld: (id: string, input: WorldInput) => call<WorldDetail>("PUT", worldPath(id), input),
  createPerson: (worldId: string, input: PersonInput) =>
    call<{ person: Person; world: WorldDetail }>("POST", `${worldPath(worldId)}/people`, input),
  setWord: (on: boolean) => call<AppState>("PUT", "/api/word", { on }),
  // The web of a world: links, who has what, deaths, and what someone or somewhere has been through.
  setLinks: (on: boolean) => call<AppState>("PUT", "/api/links", { on }),
  setInventory: (on: boolean) => call<AppState>("PUT", "/api/inventory", { on }),
  web: (worldId: string) => call<WebView>("GET", `${worldPath(worldId)}/web`),
  workOutLinks: (worldId: string) => call<{ added: number; web: WebView }>("POST", `${worldPath(worldId)}/web/work-out`, {}),
  setBetween: (change: Partial<BetweenTuning>) => call<AppState>("PUT", "/api/between", change),
  between: (worldId: string, personId: number) => call<BetweenView>("GET", `${worldPath(worldId)}/people/${personId}/between`),
  setNumbers: (worldId: string, personId: number, toId: number, to: Partial<Numbers>) => call<BetweenView>("PUT", `${worldPath(worldId)}/people/${personId}/between/${toId}`, to),
  setManners: (worldId: string, personId: number, manners: Manners) => call<BetweenView>("PUT", `${worldPath(worldId)}/people/${personId}/manners`, manners),
  writeManners: (worldId: string, personId: number) => call<Manners>("POST", `${worldPath(worldId)}/people/${personId}/manners/write`),
  setGrudge: (worldId: string, grudgeId: number, over: boolean) => call<BetweenView>("PUT", `${worldPath(worldId)}/grudges/${grudgeId}`, { over }),
  addLink: (worldId: string, link: { type: BondType; kind: string; from: number; to?: number; toName?: string; words?: string }) => call<WebView>("POST", `${worldPath(worldId)}/web/links`, link),
  mendLink: (worldId: string, key: string, change: { kind?: string; words?: string; ended?: boolean }) => call<WebView>("PUT", `${worldPath(worldId)}/web/links/${key}`, change),
  removeLink: (worldId: string, key: string) => call<WebView>("DELETE", `${worldPath(worldId)}/web/links/${key}`),
  removeDeath: (worldId: string, id: number) => call<WebView>("DELETE", `${worldPath(worldId)}/web/deaths/${id}`),
  revengePlot: (worldId: string, id: number, personId: number) => call<WebView>("POST", `${worldPath(worldId)}/web/deaths/${id}/plot`, { personId }),
  whoHas: (worldId: string, q: string) => call<{ links: Bond[] }>("GET", `${worldPath(worldId)}/web/has?q=${encodeURIComponent(q)}`),
  past: (worldId: string, kind: "person" | "place", id: number) => call<PastView>("GET", `${worldPath(worldId)}/web/${kind}/${id}`),
  visited: (worldId: string) => call<{ places: string[] }>("GET", `${worldPath(worldId)}/web/visited`),
  visitedPast: (worldId: string, at: string) => call<PastView>("GET", `${worldPath(worldId)}/web/visited?at=${encodeURIComponent(at)}`),
  setNewPlaces: (on: boolean) => call<AppState>("PUT", "/api/new-places", { on }),
  keepVisited: (worldId: string, names: string[]) => call<WorldDetail>("POST", `${worldPath(worldId)}/places/visited`, { names }),
  setNewcomers: (on: boolean) => call<AppState>("PUT", "/api/newcomers", { on }),
  // Days of their own: the switch, a world's days, one person's, days written by the AI to be looked over, and one hour of a story.
  setDays: (on: boolean) => call<AppState>("PUT", "/api/days", { on }),
  days: (worldId: string) => call<DaysView>("GET", `${worldPath(worldId)}/days`),
  setDay: (worldId: string, id: number, input: { lines?: DayLineInput[]; paused?: boolean }) => call<DaysView>("PUT", `${worldPath(worldId)}/days/${id}`, input),
  writeDays: (worldId: string, people: number[]) => call<DaysIdeas>("POST", `${worldPath(worldId)}/days/write`, { people }),
  hour: (worldId: string, storyId: number) => call<HourView>("GET", `${storyPath(worldId, storyId)}/hour`),
  setSibyl: (job: SibylJob) => call<AppState>("PUT", "/api/sibyl", job),
  setSeeds: (on: boolean) => call<AppState>("PUT", "/api/seeds", { on }),
  suggestSeeds: (worldId: string, line: string, starts: string) => call<SeedAnswer>("POST", `/api/worlds/${worldId}/seeds`, { line, starts }),
  keepSeeds: (worldId: string, keep: SeedKeep) => call<{ kept: SeedKept; world: WorldDetail }>("POST", `/api/worlds/${worldId}/seeds/keep`, keep),
  // Fresh material: the two switches, and one person's own ways of showing a moment.
  setFresh: (input: { trim?: boolean; stock?: boolean }) => call<AppState>("PUT", "/api/fresh", input),
  /** One person as a file, and what came with one that was brought in. */
  personFile: (worldId: string, id: number) => call<{ card: Record<string, unknown>; picture: boolean }>("GET", `${worldPath(worldId)}/people/${id}/card`),
  keepExtras: (worldId: string, id: number, extras: PersonExtras) => call<{ missed: string[] }>("POST", `${worldPath(worldId)}/people/${id}/card`, extras),
  ways: (worldId: string, id: number) => call<WaysView>("GET", `${worldPath(worldId)}/people/${id}/ways`),
  setWays: (worldId: string, id: number, ways: Record<string, string[]>) => call<WaysView>("PUT", `${worldPath(worldId)}/people/${id}/ways`, { ways }),
  writeWays: (worldId: string, id: number) => call<WaysView>("POST", `${worldPath(worldId)}/people/${id}/ways/write`, {}),
  updatePerson: (worldId: string, id: number, input: PersonInput) =>
    call<WorldDetail>("PUT", `${worldPath(worldId)}/people/${id}`, input),
  /** Where a person's picture is. Its stamp is in the address, so a changed picture is a new address. */
  pictureUrl: (worldId: string, person: Pick<Person, "id" | "picture">) => `${worldPath(worldId)}/people/${person.id}/picture?v=${person.picture}`,
  setPicture: (worldId: string, id: number, picture: Blob) => call<WorldDetail>("PUT", `${worldPath(worldId)}/people/${id}/picture`, picture),
  clearPicture: (worldId: string, id: number) => call<WorldDetail>("DELETE", `${worldPath(worldId)}/people/${id}/picture`),
  createPlace: (worldId: string, input: PlaceInput) => call<WorldDetail>("POST", `${worldPath(worldId)}/places`, input),
  /** Has an AI work out which place is inside which. */
  placeWorld: (worldId: string) => call<{ placed: number; made: string[]; backup: boolean; world: WorldDetail }>("POST", `${worldPath(worldId)}/places/work-out`, {}),
  updatePlace: (worldId: string, id: number, input: PlaceInput) =>
    call<WorldDetail>("PUT", `${worldPath(worldId)}/places/${id}`, input),

  // Deleting, and putting back. Only deleteWorldForGood destroys anything.
  renameStory: (worldId: string, storyId: number, title: string) => call<WorldDetail>("PUT", storyPath(worldId, storyId), { title }),
  deleteStory: (worldId: string, storyId: number) => call<WorldDetail>("DELETE", storyPath(worldId, storyId)),
  restoreStory: (worldId: string, storyId: number) => call<WorldDetail>("POST", `${storyPath(worldId, storyId)}/restore`, {}),
  deletePerson: (worldId: string, id: number) => call<WorldDetail>("DELETE", `${worldPath(worldId)}/people/${id}`),
  restorePerson: (worldId: string, id: number) => call<WorldDetail>("POST", `${worldPath(worldId)}/people/${id}/restore`, {}),
  deletePlace: (worldId: string, id: number) => call<WorldDetail>("DELETE", `${worldPath(worldId)}/places/${id}`),
  restorePlace: (worldId: string, id: number) => call<WorldDetail>("POST", `${worldPath(worldId)}/places/${id}/restore`, {}),
  deleteWorld: (worldId: string) => call<{ worlds: DeletedWorld[] }>("DELETE", worldPath(worldId)),
  deletedWorlds: () => call<{ worlds: DeletedWorld[] }>("GET", "/api/deleted-worlds"),
  restoreDeletedWorld: (worldId: string) => call<WorldDetail>("POST", `/api/deleted-worlds/${encodeURIComponent(worldId)}/restore`, {}),
  deleteWorldForGood: (worldId: string) => call<{ worlds: DeletedWorld[] }>("DELETE", `/api/deleted-worlds/${encodeURIComponent(worldId)}`),

  backupUrl: (worldId: string) => `${worldPath(worldId)}/backup`,
  /** The address of a story as a file to keep. */
  storyFileUrl: (worldId: string, storyId: number) => `${worldPath(worldId)}/stories/${storyId}/file`,
  /** Send a backup file as it is. It comes back as a new world. */
  restoreWorld: async (file: Blob): Promise<WorldDetail> => {
    let res: Response;
    try {
      res = await fetch("/api/worlds/restore", { method: "POST", headers: { "content-type": "application/octet-stream" }, body: file });
    } catch {
      throw new ApiError("Cerberus isn't answering. Check that its window is still open on this PC.", 0);
    }
    const json = (await res.json().catch(() => null)) as { error?: string } | WorldDetail | null;
    if (!res.ok) {
      throw new ApiError(json && "error" in json && json.error ? json.error : `Cerberus answered with an error (${res.status}).`, res.status);
    }
    return json as WorldDetail;
  },

  memory: (worldId: string) => call<MemoryView>("GET", `${worldPath(worldId)}/memory`),
  addFact: (worldId: string, input: FactInput) => call<MemoryView>("POST", `${worldPath(worldId)}/memory`, input),
  updateFact: (worldId: string, factId: number, input: FactInput) =>
    call<MemoryView>("PUT", `${worldPath(worldId)}/memory/${factId}`, input),
  pinFact: (worldId: string, factId: number, pinned: boolean) =>
    call<MemoryView>("POST", `${worldPath(worldId)}/memory/${factId}/pin`, { pinned }),
  removeFact: (worldId: string, factId: number) => call<MemoryView>("DELETE", `${worldPath(worldId)}/memory/${factId}`),
  restoreFact: (worldId: string, factId: number) => call<MemoryView>("POST", `${worldPath(worldId)}/memory/${factId}/restore`, {}),
  endFact: (worldId: string, factId: number, reason: string) =>
    call<MemoryView>("POST", `${worldPath(worldId)}/memory/${factId}/end`, { reason }),
  reopenFact: (worldId: string, factId: number) => call<MemoryView>("POST", `${worldPath(worldId)}/memory/${factId}/reopen`, {}),
  setAccount: (worldId: string, sceneId: number, text: string) =>
    call<MemoryView>("PUT", `${worldPath(worldId)}/scenes/${sceneId}/account`, { text }),

  /** Intros that came together, from one file or one form. One that is there already is not added twice. */
  addIntros: (worldId: string, intros: readonly IntroInput[]) => request<{ added: Intro[]; had: Intro[]; world: WorldDetail }>("POST", `/api/worlds/${worldId}/intros`, { intros }),
  changeIntro: (worldId: string, id: number, intro: { title: string; text: string }) => request<WorldDetail>("PUT", `/api/worlds/${worldId}/intros/${id}`, intro),
  deleteIntro: (worldId: string, id: number) => request<WorldDetail>("DELETE", `/api/worlds/${worldId}/intros/${id}`),
  createStory: (worldId: string, input: NewStoryInput) =>
    call<{ storyId: number }>("POST", `${worldPath(worldId)}/stories`, input),
  story: (worldId: string, storyId: number) => call<PlayState>("GET", storyPath(worldId, storyId)),
  streamUrl: (worldId: string, storyId: number) => `${storyPath(worldId, storyId)}/stream`,
  /** The reply being written right now, for a screen that cannot keep the stream open. */
  live: (worldId: string, storyId: number) => call<LiveNow>("GET", `${storyPath(worldId, storyId)}/live`),
  /** `map` says it was said on a dungeon's map, where the answer is kept short. */
  send: (worldId: string, storyId: number, text: string, note: string, map = false) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/send`, { text, note, map }),
  /** Keeps the line being written, so that another device opening the story finds it. */
  keepDraft: (worldId: string, storyId: number, text: string, note: string, outlive = false) =>
    call<KeptDraft>("PUT", `${storyPath(worldId, storyId)}/draft`, { text, note }, { outlive }),
  continueStory: (worldId: string, storyId: number, note: string) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/continue`, { note }),
  regenerate: (worldId: string, storyId: number) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/regenerate`, {}),
  stop: (worldId: string, storyId: number) => call<{ ok: boolean }>("POST", `${storyPath(worldId, storyId)}/stop`, {}),
  /** With `since`, nothing that stood in the story before that line is taken off. */
  undo: (worldId: string, storyId: number, since?: number) =>
    call<{ restored: TakenBack; state: PlayState }>("POST", `${storyPath(worldId, storyId)}/undo${since === undefined ? "" : `?since=${since}`}`, {}),
  /** Deletes a line and everything below it. */
  cut: (worldId: string, storyId: number, messageId: number) =>
    call<{ restored: TakenBack; state: PlayState }>("POST", `${storyPath(worldId, storyId)}/messages/${messageId}/cut`, {}),
  redo: (worldId: string, storyId: number) =>
    call<{ line: { text: string; note: string }; state: PlayState }>("POST", `${storyPath(worldId, storyId)}/redo`, {}),
  /** Swaps the story over to a telling that was left. Answers with the story as it then stands. */
  goToTelling: (worldId: string, storyId: number, id: number) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/telling`, { id }),
  editMessage: (worldId: string, storyId: number, messageId: number, text: string) =>
    call<PlayState>("PUT", `${storyPath(worldId, storyId)}/messages/${messageId}`, { text }),
  chooseVersion: (worldId: string, storyId: number, messageId: number, index: number) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/messages/${messageId}/version`, { index }),
  /** The bytes of a picture under a reply. */
  scenePictureUrl: (worldId: string, storyId: number, pictureId: number) => `${storyPath(worldId, storyId)}/pictures/${pictureId}`,
  drawScene: (worldId: string, storyId: number, messageId: number, ask: { words?: string; way?: string }) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/messages/${messageId}/picture`, ask),
  stopScenePicture: (worldId: string, storyId: number, messageId: number) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/messages/${messageId}/picture/stop`, {}),
  swapScenePicture: (worldId: string, storyId: number, messageId: number) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/messages/${messageId}/picture/swap`, {}),
  removeScenePicture: (worldId: string, storyId: number, messageId: number) => call<PlayState>("DELETE", `${storyPath(worldId, storyId)}/messages/${messageId}/picture`),
  prompt: (worldId: string, storyId: number, messageId: number, versionId: number) =>
    call<PromptView>("GET", `${storyPath(worldId, storyId)}/messages/${messageId}/versions/${versionId}/prompt`),
  extensions: () => call<{ extensions: Extension[] }>("GET", "/api/extensions").then((r) => r.extensions),
  /** Looks on GitHub for repositories whose author says they are one. */
  findExtensions: () => call<{ found: Found[] }>("GET", "/api/extensions/find").then((r) => r.found),
  /** What a link leads to, before it is put in. */
  lookAtExtension: (repo: string) => call<Offered>("POST", "/api/extensions/look", { repo }),
  putExtension: (repo: string, commit: string) => call<{ extensions: Extension[] }>("POST", "/api/extensions", { repo, commit }).then((r) => r.extensions),
  putExtensionFiles: (files: { manifest: string; code: string; style: string }) => call<{ extensions: Extension[] }>("POST", "/api/extensions/files", files).then((r) => r.extensions),
  setExtension: (id: string, to: { on?: boolean; dayCap?: number }) => call<{ extensions: Extension[] }>("PUT", `/api/extensions/${id}`, to).then((r) => r.extensions),
  removeExtension: (id: string) => call<{ extensions: Extension[] }>("DELETE", `/api/extensions/${id}`).then((r) => r.extensions),
  extensionFrame: (id: string, stamp: string) => `/api/extensions/${id}/frame?v=${stamp}`,
  extensionAsk: (id: string, text: string, system: string) => call<{ text: string }>("POST", `/api/extensions/${id}/ask`, { text, system }).then((r) => r.text),
  extensionSaved: (id: string) => call<{ value: unknown }>("GET", `/api/extensions/${id}/saved`).then((r) => r.value),
  extensionSave: (id: string, value: unknown) => call<{ ok: true }>("PUT", `/api/extensions/${id}/saved`, { value }),
  core: () => call<CoreView>("GET", "/api/core"),
  /** One piece of Cerberus Core, or all of them when no piece is named. */
  setCore: (on: boolean, piece?: CoreId) => call<CoreView>("PUT", "/api/core", { on, ...(piece ? { piece } : {}) }),
  bugReportUrl: () => `/api/bug-report${settingsWorld ? `?of=${encodeURIComponent(settingsWorld)}` : ""}`,
  promptLog: () => call<LogView>("GET", "/api/prompt-log"),
  loggedRequest: (id: string) => call<LoggedRequest>("GET", `/api/prompt-log/${id}`),
  setPromptLog: (on: boolean) => call<LogView>("PUT", "/api/prompt-log", { on }),
  clearPromptLog: () => call<LogView>("DELETE", "/api/prompt-log"),
  /** What the narrator thought before one version of a reply. Empty when none was kept. */
  thinking: (worldId: string, storyId: number, messageId: number, versionId: number) =>
    call<{ text: string }>("GET", `${storyPath(worldId, storyId)}/messages/${messageId}/versions/${versionId}/thinking`),
  updateScene: (worldId: string, storyId: number, scene: SceneInput) =>
    call<PlayState>("PUT", `${storyPath(worldId, storyId)}/scene`, scene),
  setCast: (worldId: string, storyId: number, member: CastMember) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/scene/cast`, member),
  stayInScene: (worldId: string, storyId: number) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/scene/stay`),
  endScene: (worldId: string, storyId: number, scene: SceneInput, castIds: number[]) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/scene/end`, { ...scene, castIds }),
  retryNotes: (worldId: string, storyId: number) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/notes/retry`, {}),
  // The tracker: a line written by hand, a fact or a line fixed, the world view, and the fields of a world's own.
  setTrackLine: (worldId: string, storyId: number, input: LineInput) => call<PlayState>("PUT", `${storyPath(worldId, storyId)}/track/line`, input),
  setTrackLock: (worldId: string, storyId: number, input: LockInput) => call<PlayState>("PUT", `${storyPath(worldId, storyId)}/track/lock`, input),
  readBehind: (worldId: string, storyId: number) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/track/behind`, {}),
  stopReadingBehind: (worldId: string, storyId: number) => call<PlayState>("DELETE", `${storyPath(worldId, storyId)}/track/behind`),
  worldNow: (worldId: string, storyId: number) => call<WorldNow>("GET", `${storyPath(worldId, storyId)}/now`),
  trackHistory: (worldId: string, storyId: number) => call<TrackHistory>("GET", `${storyPath(worldId, storyId)}/track/history`),
  trackerFields: (worldId: string) => call<OwnField[]>("GET", `${worldPath(worldId)}/tracker-fields`),
  setTrackerFields: (worldId: string, fields: Partial<OwnField>[]) => call<OwnField[]>("PUT", `${worldPath(worldId)}/tracker-fields`, { fields }),
  ideas: (worldId: string, storyId: number) => call<{ ideas: string[] }>("POST", `${storyPath(worldId, storyId)}/ideas`, {}),
  dice: (worldId: string, storyId: number, label: string, sides: number, bonus: number) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/dice`, { label, sides, bonus }),

  // The rule book: reading it, and playing by it in a world that has it switched on.
  rulebook: () => call<RulebookInfo>("GET", "/api/rulebook"),
  rulebookSearch: (q: string, kind?: RuleKind | "section") =>
    call<RuleHit[]>("GET", `/api/rulebook/search?q=${encodeURIComponent(q)}${kind ? `&kind=${kind}` : ""}&limit=30`),
  rulebookEntries: (kind: RuleKind) => {
    const book = call<RuleEntry[]>("GET", `/api/rulebook/entries?kind=${kind}`);
    return kind === "spell" ? withOwnEntries(book) : book;
  },
  /** Every spell of the book, each with the start of what it does: the list a sheet's spells are chosen from. */
  rulebookSpells: () => withOwnListed(call<SpellListed[]>("GET", "/api/rulebook/spells")),
  rulebookEntry: (id: string) => call<RuleEntryView>("GET", `/api/rulebook/entry?id=${encodeURIComponent(id)}`),
  rulebookSection: async (id: string) => (await ownSection(id)) ?? call<RuleSectionView>("GET", `/api/rulebook/section?id=${encodeURIComponent(id)}`),
  worldRulebook: (worldId: string) => call<RulebookWorldView>("GET", `${worldPath(worldId)}/rulebook`),
  setWorldRulebook: (worldId: string, change: Partial<Omit<RulebookSetting, "shotsFree" | "foesPlain" | "partyAsks"> & { shotsFree: boolean; foesPlain: boolean; partyAsks: boolean }>) => call<RulebookWorldView>("PUT", `${worldPath(worldId)}/rulebook`, change),
  setSheet: (worldId: string, personId: number, sheet: Sheet, remade = false) =>
    call<RulebookWorldView>("PUT", `${worldPath(worldId)}/people/${personId}/sheet`, remade ? { ...sheet, remade } : sheet),
  clearSheet: (worldId: string, personId: number) => call<RulebookWorldView>("DELETE", `${worldPath(worldId)}/people/${personId}/sheet`),
  /** The species a world made for itself, written as a whole list. */
  setOwnSpecies: (worldId: string, species: OwnSpeciesInput[]) => call<RulebookWorldView>("PUT", `${worldPath(worldId)}/rulebook/species`, { species }),
  /** Brings files of subclasses into the world: all of them, or none when one cannot be read. */
  importSubclasses: (worldId: string, files: { name: string; text: string }[]) => call<RulebookWorldView>("POST", `${worldPath(worldId)}/rulebook/subclasses`, { files }),
  removeSubclass: (worldId: string, id: string) => call<RulebookWorldView>("DELETE", `${worldPath(worldId)}/rulebook/subclasses/${encodeURIComponent(id)}`),
  /** The same for files of backgrounds. */
  importBackgrounds: (worldId: string, files: { name: string; text: string }[]) => call<RulebookWorldView>("POST", `${worldPath(worldId)}/rulebook/backgrounds`, { files }),
  /** The spells the world has of its own, and bringing files of them in. */
  worldSpells: (worldId: string) => call<OwnSpell[]>("GET", `${worldPath(worldId)}/rulebook/spells`),
  importSpells: (worldId: string, files: { name: string; text: string }[]) => call<RulebookWorldView>("POST", `${worldPath(worldId)}/rulebook/spells`, { files }).then((v) => (haveWorldSpells(worldId, v.spells), v)),
  removeSpell: (worldId: string, id: string) => call<RulebookWorldView>("DELETE", `${worldPath(worldId)}/rulebook/spells/${encodeURIComponent(id)}`).then((v) => (haveWorldSpells(worldId, v.spells), v)),
  removeBackground: (worldId: string, id: string) => call<RulebookWorldView>("DELETE", `${worldPath(worldId)}/rulebook/backgrounds/${encodeURIComponent(id)}`),
  /** The same for files of feats. */
  importFeats: (worldId: string, files: { name: string; text: string }[]) => call<RulebookWorldView>("POST", `${worldPath(worldId)}/rulebook/feats`, { files }),
  removeFeat: (worldId: string, id: string) => call<RulebookWorldView>("DELETE", `${worldPath(worldId)}/rulebook/feats/${encodeURIComponent(id)}`),
  /** Keeps a map to fight on: as another, or over the one whose id it has. */
  keepGround: (worldId: string, ground: Omit<OwnGround, "id"> & { id?: string }) => call<RulebookWorldView>("POST", `${worldPath(worldId)}/rulebook/grounds`, ground),
  removeGround: (worldId: string, id: string) => call<RulebookWorldView>("DELETE", `${worldPath(worldId)}/rulebook/grounds/${encodeURIComponent(id)}`),
  /** Adds to the Experience Points of the player's own character: a number, or what the opponents who are down are worth. */
  addExperience: (worldId: string, storyId: number, input: ExperienceRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/experience`, input),
  /** Roll a check. With `askId` it answers the narrator's request, whose own terms are used. */
  check: (worldId: string, storyId: number, input: Partial<CheckInput>) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/check`, input),
  skipCheckAsk: (worldId: string, storyId: number, askId: number) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/check/asks/${askId}/skip`, {}),
  /** Damage, healing, a Death Saving Throw and the rest, in a world played the Full way. */
  bookHp: (worldId: string, storyId: number, input: HpRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/hp`, input),
  /** One attack by someone in the scene on someone else in it, rolled by the app. */
  bookAttack: (worldId: string, storyId: number, input: AttackRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/attack`, input),
  /** A spell is cast from someone's sheet, rolled again, or let go. */
  bookCast: (worldId: string, storyId: number, input: CastRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/cast`, input),
  /** A Short Rest or a Long Rest is taken by some of the people in the scene. */
  bookRest: (worldId: string, storyId: number, input: RestRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/rest`, input),
  /** Heroic Inspiration: one die of the last line is thrown again. */
  bookInspire: (worldId: string, storyId: number, input: InspireRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/inspire`, input),
  bookMend: (worldId: string, storyId: number, input: MendRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/mend`, input),
  bookGrab: (worldId: string, storyId: number, input: GrabRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/grab`, input),
  bookUse: (worldId: string, storyId: number, input: UseRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/use`, input),
  /** A Reaction that answers the hit that just landed: the same attack is made again with it. */
  bookAnswer: (worldId: string, storyId: number, input: AnswerRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/answer`, input),
  /** What a person carries, on their own page. */
  goods: (worldId: string, personId: number) => call<Goods>("GET", `${worldPath(worldId)}/people/${personId}/goods`),
  setGoods: (worldId: string, personId: number, text: string) => call<Goods>("PUT", `${worldPath(worldId)}/people/${personId}/goods`, { text }),
  /** Something changes hands in a story. */
  changeGoods: (worldId: string, storyId: number, input: GoodsRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/goods`, input),
  gatherShots: (worldId: string, storyId: number, personId: number) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/goods/gather`, { personId }),
  answerGoods: (worldId: string, storyId: number, offerId: number, yes: boolean) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/goods/offers/${offerId}`, { yes }),
  /** One thing in a fight: it begins, the turn passes, the app plays a turn, someone joins or leaves, it ends. */
  dungeon: (worldId: string, storyId: number, input: DungeonRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/dungeon`, input),
  bookFight: (worldId: string, storyId: number, input: FightRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/fight`, input),
  /** Somebody of the player's walks to a square of the map a fight is on. */
  bookWalk: (worldId: string, storyId: number, input: WalkRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/fight/walk`, input),
  /** The fight the narrator called is begun, or let go. */
  bookFightCalled: (worldId: string, storyId: number, callId: number, yes: boolean) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/fight/called/${callId}`, { yes }),
  /** The player's last move in a fight, taken back. */
  bookFightBack: (worldId: string, storyId: number) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/fight/back`, {}),
  /** One short line to those beside the player, and what they call back. */
  bookFightTalk: (worldId: string, storyId: number, text: string) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/fight/talk`, { text }),
  /** What the player does, told to the narrator: it answers in short, and the app does what comes of it. */
  bookFightTell: (worldId: string, storyId: number, text: string) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/fight/tell`, { text }),
  /** The fight is over, and is told in short. */
  bookFightFinish: (worldId: string, storyId: number, outcome: Outcome, words: string) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/fight/finish`, { outcome, words }),
  bookOpponents: (worldId: string, storyId: number, input: OpponentsRequest) => call<PlayState>("POST", `${storyPath(worldId, storyId)}/book/opponents`, input),
  /** Asks an AI once which roll, attack or spell the latest of the story and the line begun call for. Nothing is rolled or spent by it. */
  whichRoll: (worldId: string, storyId: number, line: string) => call<WhichRoll>("POST", `${storyPath(worldId, storyId)}/check/which`, { line }),
  whichAttack: (worldId: string, storyId: number, line: string) => call<Which<FilledAttack>>("POST", `${storyPath(worldId, storyId)}/book/attack/which`, { line }),
  whichCast: (worldId: string, storyId: number, line: string) => call<Which<FilledCast>>("POST", `${storyPath(worldId, storyId)}/book/cast/which`, { line }),
  /** Asks an AI once which stat blocks the latest of the story calls for, and how many. Nobody is brought in by it. */
  bookOpponentsFill: (worldId: string, storyId: number) => call<OpponentsFilled>("POST", `${storyPath(worldId, storyId)}/book/opponents/fill`, {}),

  /** Everyone's tags in a world. A sealed one is never among them: the server does not hand it over. */
  conditions: (worldId: string) => call<{ conditions: Condition[] }>("GET", `${worldPath(worldId)}/conditions`),
  /** The cards a tag is given from in this world. */
  tags: (worldId: string) => call<TagCardsView>("GET", `${worldPath(worldId)}/tags`),
  setTags: (worldId: string, cards: readonly ConditionCard[]) => call<TagCardsView>("PUT", `${worldPath(worldId)}/tags`, { cards }),
  resetTags: (worldId: string) => call<TagCardsView>("DELETE", `${worldPath(worldId)}/tags`),
  giveCondition: (worldId: string, personId: number, input: ConditionInput) =>
    call<{ conditions: Condition[] }>("POST", `${worldPath(worldId)}/people/${personId}/conditions`, input),
  endCondition: (worldId: string, conditionId: number, reason: string, storyId: number | null) =>
    call<{ conditions: Condition[] }>("POST", `${worldPath(worldId)}/conditions/${conditionId}/end`, { reason, storyId }),
  removeCondition: (worldId: string, conditionId: number) =>
    call<{ conditions: Condition[] }>("DELETE", `${worldPath(worldId)}/conditions/${conditionId}`),

  arcs: (worldId: string) => call<{ arcs: Arc[] }>("GET", `${worldPath(worldId)}/arcs`),
  setPhases: (worldId: string, personId: number, phases: PhaseCard[]) =>
    call<{ arcs: Arc[] }>("PUT", `${worldPath(worldId)}/people/${personId}/phases`, { phases }),
  removePhases: (worldId: string, personId: number) => call<{ arcs: Arc[] }>("DELETE", `${worldPath(worldId)}/people/${personId}/phases`),
  moveOn: (worldId: string, storyId: number, arcId: number) => call<{ arcs: Arc[] }>("POST", `${storyPath(worldId, storyId)}/arcs/${arcId}/move`, {}),
  stayPut: (worldId: string, arcId: number) => call<{ arcs: Arc[] }>("DELETE", `${worldPath(worldId)}/arcs/${arcId}/move`),

  covers: (worldId: string) => call<{ covers: Cover[] }>("GET", `${worldPath(worldId)}/covers`),
  setCovers: (worldId: string, personId: number, covers: CoverInput[], skill: LiarSkill) =>
    call<{ covers: Cover[] }>("PUT", `${worldPath(worldId)}/people/${personId}/covers`, { covers, skill }),
  truthOut: (worldId: string, storyId: number, coverId: number, reason: string) =>
    call<{ covers: Cover[] }>("POST", `${storyPath(worldId, storyId)}/covers/${coverId}/out`, { reason }),
  truthBackIn: (worldId: string, coverId: number) => call<{ covers: Cover[] }>("DELETE", `${worldPath(worldId)}/covers/${coverId}/out`),

  rumours: (worldId: string) => call<{ rumours: Rumour[] }>("GET", `${worldPath(worldId)}/rumours`),
  addRumour: (worldId: string, input: RumourInput) => call<{ rumours: Rumour[] }>("POST", `${worldPath(worldId)}/rumours`, input),
  changeRumour: (worldId: string, rumourId: number, input: RumourInput) =>
    call<{ rumours: Rumour[] }>("PUT", `${worldPath(worldId)}/rumours/${rumourId}`, input),
  removeRumour: (worldId: string, rumourId: number) => call<{ rumours: Rumour[] }>("DELETE", `${worldPath(worldId)}/rumours/${rumourId}`),

  quests: (worldId: string, storyId: number) => call<QuestsView>("GET", `${storyPath(worldId, storyId)}/quests`),
  addQuest: (worldId: string, storyId: number, kind: QuestKind, text: string) => call<QuestsView>("POST", `${storyPath(worldId, storyId)}/quests`, { kind, text }),
  changeQuest: (worldId: string, storyId: number, questId: number, input: { kind?: QuestKind; text?: string }) =>
    call<QuestsView>("PUT", `${storyPath(worldId, storyId)}/quests/${questId}`, input),
  closeQuest: (worldId: string, storyId: number, questId: number, how: QuestEnd, note: string) =>
    call<QuestsView>("POST", `${storyPath(worldId, storyId)}/quests/${questId}/close`, { how, note }),
  reopenQuest: (worldId: string, storyId: number, questId: number) => call<QuestsView>("POST", `${storyPath(worldId, storyId)}/quests/${questId}/reopen`, {}),
  dropQuest: (worldId: string, storyId: number, questId: number) => call<QuestsView>("DELETE", `${storyPath(worldId, storyId)}/quests/${questId}`),
  /** Yes or no to "the story shows this finished". */
  answerQuest: (worldId: string, storyId: number, offerId: number, yes: boolean) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/quests/offers/${offerId}`, { yes }),

  material: (worldId: string) => call<MaterialView>("GET", `${worldPath(worldId)}/material`),
  addKnife: (worldId: string, personId: number, text: string) => call<MaterialView>("POST", `${worldPath(worldId)}/knives`, { personId, text }),
  changeKnife: (worldId: string, knifeId: number, text: string) => call<MaterialView>("PUT", `${worldPath(worldId)}/knives/${knifeId}`, { text }),
  removeKnife: (worldId: string, knifeId: number) => call<MaterialView>("DELETE", `${worldPath(worldId)}/knives/${knifeId}`),
  addCard: (worldId: string, luck: Luck, text: string) => call<MaterialView>("POST", `${worldPath(worldId)}/cards`, { luck, text }),
  changeCard: (worldId: string, cardId: number, luck: Luck, text: string) => call<MaterialView>("PUT", `${worldPath(worldId)}/cards/${cardId}`, { luck, text }),
  removeCard: (worldId: string, cardId: number) => call<MaterialView>("DELETE", `${worldPath(worldId)}/cards/${cardId}`),

  /** Set one of a reply's two scores by hand. Null gives it back to its reader. */
  fixScore: (worldId: string, storyId: number, turnId: number, of: "tension" | "going", score: number | null) =>
    call<PlayState>("PUT", `${storyPath(worldId, storyId)}/${of}/${turnId}`, { score }),
  /** Good, Stale or Too much. Null takes it back. */
  judgeHead: (worldId: string, storyId: number, eventId: number, verdict: HeadVerdict | null) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/heads/events/${eventId}/verdict`, { verdict }),
  /** Takes one of Evil's two offers, or with null neither. Only what was taken says what it costs. */
  answerBargain: (worldId: string, storyId: number, id: number, take: 0 | 1 | null) =>
    call<{ price: string; state: PlayState }>("POST", `${storyPath(worldId, storyId)}/bargain/${id}`, { take }),
  setBargains: (bargains: boolean) => call<AppState>("PUT", "/api/heads", { bargains }),
  answerEarned: (worldId: string, storyId: number, earnedId: number, yes: boolean) =>
    call<PlayState>("POST", `${storyPath(worldId, storyId)}/heads/earned/${earnedId}`, { yes }),

  moves: (worldId: string) => call<WorldMoves>("GET", `${worldPath(worldId)}/moves`),
  addHappening: (worldId: string, input: HappeningInput) => call<WorldMoves>("POST", `${worldPath(worldId)}/happenings`, input),
  changeHappening: (worldId: string, id: number, input: HappeningInput) => call<WorldMoves>("PUT", `${worldPath(worldId)}/happenings/${id}`, input),
  removeHappening: (worldId: string, id: number) => call<WorldMoves>("DELETE", `${worldPath(worldId)}/happenings/${id}`),
  addPlot: (worldId: string, input: PlotInput) => call<WorldMoves>("POST", `${worldPath(worldId)}/plots`, input),
  changePlot: (worldId: string, id: number, input: PlotInput) => call<WorldMoves>("PUT", `${worldPath(worldId)}/plots/${id}`, input),
  removePlot: (worldId: string, id: number) => call<WorldMoves>("DELETE", `${worldPath(worldId)}/plots/${id}`),
  startSecond: (worldId: string, input: SecondInput) => call<WorldMoves>("POST", `${worldPath(worldId)}/second`, input),
  retrySecond: (worldId: string) => call<WorldMoves>("POST", `${worldPath(worldId)}/second/retry`, {}),
  /** Unseals the second story and everything it left behind. It cannot be sealed again. */
  openSecond: (worldId: string) => call<WorldMoves & { storyId: number }>("POST", `${worldPath(worldId)}/second/open`, {}),

  changes: (worldId: string, storyId: number) => call<ChangesPage>("GET", `${storyPath(worldId, storyId)}/changes`),
  answerChange: (worldId: string, storyId: number, askId: number, choice: ChangeChoice, text = "") =>
    call<ChangesPage>("POST", `${storyPath(worldId, storyId)}/changes/${askId}`, { choice, text }),

  heard: (worldId: string, storyId: number) => call<{ heard: HeardLine[] }>("GET", `${storyPath(worldId, storyId)}/heard`),
  /** How long this story's replies took and what was sent for them. */
  word: (worldId: string, storyId: number) => call<WordView>("GET", `${storyPath(worldId, storyId)}/word`),
  setWordSeen: (worldId: string, storyId: number, id: number, seen: HappeningSeen) => call<WordView>("PUT", `${storyPath(worldId, storyId)}/word/${id}`, { seen }),
  usage: (worldId: string, storyId: number) => call<{ usage: StoryUsage }>("GET", `${storyPath(worldId, storyId)}/usage`),
  insight: (worldId: string, storyId: number, factId: number) =>
    call<{ read: InsightRead; heard: HeardLine[] }>("POST", `${storyPath(worldId, storyId)}/heard/${factId}/insight`, {}),
};

export function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong.";
}
