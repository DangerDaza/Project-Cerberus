// The addresses the screen uses for voices.
//
// What makes it safe to read a story aloud is decided here, and by what is
// left out:
//
//   - Nothing is read while voices are switched off, and they start off.
//   - The screen never sends words to be read. It names a reply and a
//     paragraph in it, and the words are taken from the story as saved. So
//     only what a narrator's reply shows can reach a voice service: never a
//     private note, a prompt, a preset, what a head thought, or a tracker.
//   - The address for reading sits under a story's own address, where a
//     sealed story does not exist. Nothing in a sealed story can be read.
//   - Trying a voice reads one fixed sentence.
//   - A key is typed, changed and tried at the PC only, and no answer of
//     these addresses holds one.
//   - Cerberus's own voice is fetched, tried and removed at the PC only, and
//     its files are fetched only by the button that says so.

import type { Context, Handler, Hono } from "hono";
import { parseBlocks } from "../../shared/blocks.ts";
import {
  BUILTIN_PIECE_MAX,
  BUILTIN_VOICES,
  PIECE_MAX,
  SAMPLE_LINE,
  VOICE_KINDS,
  VOICE_KIND_LABEL,
  isCustomVoiceId,
  piecesOf,
  readAutoLimit,
  readPick,
  readSpeed,
  saidOf,
  type PersonVoices,
  type VoiceJob,
  type VoiceKind,
  type VoicePick,
  type VoiceServiceInput,
  type BuiltinTryResult,
  type VoiceTestResult,
  type VoicesView,
} from "../../shared/voice.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import type { Play } from "../play.ts";
import type { BuiltinVoice } from "./builtin.ts";
import { customVoiceRoutes } from "./custom-routes.ts";
import { ServiceRefused, Unreachable, forgetSpoken, listVoices, speak as speakAtPc, tryService, voiceAddress, type Spoken } from "./speak.ts";
import {
  createVoiceService,
  deleteVoiceService,
  getVoiceJob,
  getVoiceService,
  listVoiceServices,
  personVoices,
  setPersonVoice,
  setVoiceJob,
  toVoiceServiceInfo,
  updateVoiceService,
  type VoiceService,
} from "./store.ts";

export interface VoiceRouteDeps {
  app: AppDb;
  play: Play;
  /** Cerberus's own voice. One for the whole app, whichever door asks. */
  builtin: BuiltinVoice;
  /** True for the door other devices come in by. */
  outside: boolean;
  /** Wraps what only the PC's own door does. */
  atPc: (handler: Handler) => Handler;
  world: (c: Context) => WorldDb;
  id: (c: Context, name: string) => number;
}

type Body = Record<string, unknown>;

async function read(c: Context): Promise<Body> {
  try {
    const b: unknown = await c.req.json();
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Body;
  } catch {
    // fall through
  }
  throw new UserError("The request was not understood.");
}

function text(b: Body, key: string, max: number): string {
  const v = b[key];
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") throw new UserError(`"${key}" should be text.`);
  if (v.length > max) throw new UserError(`"${key}" is too long.`);
  return v;
}

function whole(b: Body, key: string, fallback?: number): number {
  const v = b[key];
  if (typeof v === "number" && Number.isInteger(v) && v >= 0) return v;
  if (fallback !== undefined && (v === undefined || v === null)) return fallback;
  throw new UserError(`"${key}" should be a whole number.`);
}

function serviceInput(b: Body): VoiceServiceInput {
  const kind = text(b, "kind", 20);
  if (!(VOICE_KINDS as readonly string[]).includes(kind)) throw new UserError("Choose what kind of voice service this is.");
  const input: VoiceServiceInput = {
    name: text(b, "name", 80).trim(),
    kind: kind as VoiceKind,
    baseUrl: text(b, "baseUrl", 500).trim(),
    apiKey: text(b, "apiKey", 500),
    model: text(b, "model", 200).trim(),
  };
  // It has no address or key to type: it is fetched and removed with its own buttons.
  if (input.kind === "builtin") throw new UserError("Cerberus's own voice is not set up here. It has its own buttons in Settings, under Voices.");
  if (!input.name) throw new UserError("Give the voice service a name.");
  if (input.kind !== "pretend") {
    if (input.baseUrl && !/^https?:\/\//i.test(input.baseUrl)) throw new UserError("The address should start with http:// or https://.");
    if (input.kind === "openai" && !voiceAddress(input)) throw new UserError("Say where it answers, for example http://localhost:8880 for a voice program on this PC.");
  }
  return input;
}

function sound(c: Context, spoken: Spoken, more: boolean): Response {
  return c.body(spoken.bytes as Uint8Array<ArrayBuffer>, 200, {
    "content-type": spoken.kind,
    "content-length": String(spoken.bytes.length),
    "x-cerberus-more": more ? "1" : "0",
  });
}

const OFF = "Voices are switched off. They are switched on in Settings, under Voices.";
const NO_NARRATOR = "No voice is picked for the Narrator yet. Pick one in Settings, under Voices.";

const OWN_ONLY = "Cerberus's own voice is not changed or deleted here. It has its own buttons in Settings, under Voices.";

export function voiceRoutes(hono: Hono, deps: VoiceRouteDeps): void {
  const { app, play, builtin, outside, atPc, world, id } = deps;

  // Another device is never told a voice service's address: not in the list of
  // services, and not in the sentence about one that did not answer either.
  const speak: typeof speakAtPc = async (...asked) => {
    try {
      return await speakAtPc(...asked);
    } catch (err) {
      if (outside && err instanceof Unreachable) throw new UserError(err.away, err.status);
      throw err;
    }
  };

  /**
   * Once Cerberus's own voice is on this PC, it is one of the voice services
   * to pick from, and the Narrator is given it if the Narrator had no voice.
   * A voice someone picked is never replaced.
   */
  const ownIsHere = (): void => {
    if (!builtin.downloaded()) return;
    const service = listVoiceServices(app).find((s) => s.kind === "builtin") ?? createVoiceService(app, { name: VOICE_KIND_LABEL.builtin, kind: "builtin", baseUrl: "", apiKey: "", model: "" });
    const job = getVoiceJob(app);
    if (!job.narrator) setVoiceJob(app, { ...job, narrator: { service: service.id, voice: BUILTIN_VOICES[0]!.id, label: BUILTIN_VOICES[0]!.name } });
  };
  // Its files may have been put there by hand, or fetched just before Cerberus was closed.
  ownIsHere();

  const view = (): VoicesView => {
    const services = listVoiceServices(app);
    const job = getVoiceJob(app);
    const narratorThere = job.narrator !== null && services.some((s) => s.id === job.narrator!.service);
    const missing = !job.enabled
      ? ""
      : services.length === 0
        ? builtin.status().installed
          ? "No voice service is set up yet. Download Cerberus's own voice, which needs no key, or add a voice service: both are in Settings, under Voices, at the PC Cerberus runs on."
          : "No voice service is set up yet. One is added in Settings, under Voices, at the PC Cerberus runs on."
        : !job.narrator
          ? NO_NARRATOR
          : !narratorThere
            ? "The Narrator's voice was on a voice service that is gone. Pick another in Settings, under Voices."
            : "";
    return {
      job,
      // Another device is told that a voice service is set up and what it is called.
      // Where it answers, and the last letters of its key, stay on the PC.
      services: services.map(toVoiceServiceInfo).map((info) => (outside ? { ...info, baseUrl: "", keyHint: "" } : info)),
      ready: job.enabled && narratorThere,
      missing,
      builtin: builtin.status(),
    };
  };

  const serviceOf = (pick: VoicePick | null | undefined): VoiceService | undefined => (pick ? getVoiceService(app, pick.service) : undefined);

  hono.get("/api/voices", (c) => c.json(view()));

  // The switch, the Narrator's voice, the speed, and whether anything is read without a press.
  hono.put("/api/voices", async (c) => {
    const b = await read(c);
    const before = getVoiceJob(app);
    const narrator = b.narrator === undefined ? before.narrator : b.narrator === null ? null : readPick(b.narrator);
    if (b.narrator !== undefined && b.narrator !== null && !narrator) throw new UserError("That voice could not be read.");
    if (narrator && !getVoiceService(app, narrator.service)) throw new UserError("That voice service is not set up on this PC any more.", 404);
    const job: VoiceJob = {
      enabled: b.enabled === undefined ? before.enabled : b.enabled === true,
      narrator,
      speed: b.speed === undefined ? before.speed : readSpeed(b.speed),
      auto: b.auto === undefined ? before.auto : b.auto === true,
      autoLimit: b.autoLimit === undefined ? before.autoLimit : readAutoLimit(b.autoLimit),
      readOn: b.readOn === undefined ? before.readOn : b.readOn === true,
    };
    setVoiceJob(app, job);
    return c.json(view());
  });

  // ---- voice services: made, changed, tried and removed at the PC only ----------------

  hono.post(
    "/api/voices/services",
    atPc(async (c) => {
      createVoiceService(app, serviceInput(await read(c)));
      return c.json(view());
    }),
  );

  hono.put(
    "/api/voices/services/:id",
    atPc(async (c) => {
      if (getVoiceService(app, id(c, "id"))?.kind === "builtin") throw new UserError(OWN_ONLY, 409);
      if (!updateVoiceService(app, id(c, "id"), serviceInput(await read(c)))) throw new UserError("That voice service doesn't exist.", 404);
      // What it said before may not be what it would say now.
      forgetSpoken();
      return c.json(view());
    }),
  );

  hono.delete(
    "/api/voices/services/:id",
    atPc((c) => {
      if (getVoiceService(app, id(c, "id"))?.kind === "builtin") throw new UserError(OWN_ONLY, 409);
      deleteVoiceService(app, id(c, "id"));
      forgetSpoken();
      return c.json(view());
    }),
  );

  // ---- Cerberus's own voice: fetched, tried and removed at the PC only -----------------

  // The one thing that ever fetches its files. The screen shows what it is, how
  // large, and what its makers forbid, and sends "agreed" with the button under that.
  hono.post(
    "/api/voices/builtin/fetch",
    atPc(async (c) => {
      const b = await read(c);
      if (b.agreed !== true) throw new UserError("Read what the voice may not be used for first, then download it with the button under that.");
      if (!builtin.status().installed) throw new UserError('The part of Cerberus that runs its own voice is not installed. Run "npm install" in the Cerberus folder first.', 409);
      builtin.fetch(ownIsHere);
      return c.json(view());
    }),
  );

  // Has it read one fixed sentence, to find out that it works and how fast it is on this PC.
  hono.post(
    "/api/voices/builtin/try",
    atPc(async (c) => {
      let result: BuiltinTryResult;
      try {
        result = { ok: true, ...(await builtin.measure(BUILTIN_VOICES[0]!.id, SAMPLE_LINE)), error: "" };
      } catch (err) {
        if (!(err instanceof UserError)) throw err;
        result = { ok: false, ms: 0, soundMs: 0, warm: false, error: err.message };
      }
      return c.json(result);
    }),
  );

  // Takes its files off this PC again. Anyone who was read in it is read in the Narrator's voice from then on.
  hono.delete(
    "/api/voices/builtin",
    atPc(async (c) => {
      await builtin.remove();
      for (const s of listVoiceServices(app)) if (s.kind === "builtin") deleteVoiceService(app, s.id);
      forgetSpoken();
      return c.json(view());
    }),
  );

  // Does it answer, and does it take the key? No word is read, so trying costs nothing.
  hono.post(
    "/api/voices/services/test",
    atPc(async (c) => {
      const b = await read(c);
      const input = serviceInput(b);
      // An empty key box means "the key that is saved", as it does when saving.
      const saved = typeof b.id === "number" ? getVoiceService(app, b.id) : undefined;
      const service: VoiceService = {
        id: saved?.id ?? 0,
        name: input.name,
        kind: input.kind,
        baseUrl: input.baseUrl.replace(/\/+$/, ""),
        apiKey: (input.apiKey ?? "").trim() || saved?.apiKey || "",
        model: input.model,
      };
      const started = Date.now();
      let result: VoiceTestResult;
      try {
        const voices = await tryService(service, c.req.raw.signal);
        result = { ok: true, ms: Date.now() - started, voices, error: "" };
      } catch (err) {
        if (!(err instanceof UserError)) throw err;
        result = { ok: false, ms: Date.now() - started, voices: 0, error: err.message };
      }
      return c.json(result);
    }),
  );

  // Custom voices that Google keeps: listed, made and deleted at the PC only.
  customVoiceRoutes(hono, { app, atPc, id, view });

  // The voices one service offers, to pick from. Names only: nothing of the key or the address.
  hono.get("/api/voices/services/:id/voices", async (c) => {
    const service = getVoiceService(app, id(c, "id"));
    if (!service) throw new UserError("That voice service doesn't exist.", 404);
    return c.json({ voices: await listVoices(service, c.req.raw.signal) });
  });

  // "Hear it": one voice says one fixed sentence. Nothing of a story is in it.
  hono.post("/api/voices/sample", async (c) => {
    const pick = readPick(await read(c));
    const service = serviceOf(pick);
    if (!pick || !service) throw new UserError("That voice service doesn't exist.", 404);
    return sound(c, await speak(service, pick.voice, SAMPLE_LINE, c.req.raw.signal, builtin), false);
  });

  // ---- each person's own voice, kept with their world -----------------------------------

  hono.get("/api/worlds/:world/voices", (c) => c.json({ voices: personVoices(world(c)) } satisfies { voices: PersonVoices }));

  hono.put("/api/worlds/:world/people/:id/voice", async (c) => {
    const w = world(c);
    const personId = id(c, "id");
    if (!w.listPeople().some((p) => p.id === personId)) throw new UserError("That person doesn't exist in this world.", 404);
    const b = await read(c);
    const pick = b.pick === null || b.pick === undefined ? null : readPick(b.pick);
    if (b.pick !== null && b.pick !== undefined && !pick) throw new UserError("That voice could not be read.");
    if (pick && !getVoiceService(app, pick.service)) throw new UserError("That voice service is not set up on this PC any more.", 404);
    return c.json({ voices: setPersonVoice(w, personId, pick) });
  });

  // ---- reading a reply aloud ---------------------------------------------------------------
  //
  // One paragraph of one narrator's reply, or one piece of a long paragraph.
  // This address is under a story's own, so the rule that a sealed story does
  // not exist covers it before anything here runs.
  hono.post("/api/worlds/:world/stories/:story/speak", async (c) => {
    const w = world(c);
    const storyId = id(c, "story");
    const b = await read(c);
    const messageId = whole(b, "message");
    const blockIndex = whole(b, "block");
    const part = whole(b, "part", 0);

    const job = getVoiceJob(app);
    if (!job.enabled) throw new UserError(OFF, 409);
    const story = w.getStory(storyId);
    // Asked again here, so that this never rests on the order addresses were set up in.
    if (!story || story.sealed === 1) throw new UserError("That story doesn't exist in this world.", 404);

    const messages = w.listMessages(storyId);
    const message = messages.find((m) => m.id === messageId);
    // Only what the narrator wrote into the story is read. A dice roll, a scene's opening line and what you typed are not.
    if (!message || message.role !== "narrator") throw new UserError("That line is not in this story any more.", 404);
    const last = messages.filter((m) => m.role === "narrator").at(-1);
    if (play.isWriting(w, storyId) && last?.id === message.id) throw new UserError("That reply is still being written. Listen once it is finished.", 409);

    const people = w.listPeople();
    // The same split the screen makes, so a paragraph's number means the same on both sides.
    const blocks = parseBlocks(message.text, { knownNames: people.map((p) => p.name) });
    const block = blocks[blockIndex];
    if (!block) throw new UserError("That line is not in this reply any more.", 404);

    // Whoever speaks is read in their own voice when they have one on a service that is still there.
    // Narration, something written inside the story, and everyone else, is read in the Narrator's.
    let voice: { service: VoiceService; voice: string } | null = null;
    const narratorService = serviceOf(job.narrator);
    const narrator = job.narrator && narratorService ? { service: narratorService, voice: job.narrator.voice } : null;
    if (block.type === "speech") {
      const speaker = people.find((p) => p.name.toLowerCase() === block.speaker.toLowerCase());
      const own = speaker ? personVoices(w)[String(speaker.id)] : undefined;
      const service = serviceOf(own);
      if (own && service) voice = { service, voice: own.voice };
    }
    const theirs = voice !== null;
    if (!voice) voice = narrator;

    // Cerberus's own voice is handed a few sentences at a time; a service takes a paragraph.
    const pieces = piecesOf(saidOf(block), voice?.service.kind === "builtin" ? BUILTIN_PIECE_MAX : PIECE_MAX);
    const piece = pieces[part];
    // Nothing to say: a line of marks alone, or a piece past the end.
    if (piece === undefined) return c.body(null, 204, { "x-cerberus-more": "0" });
    if (!voice) throw new UserError(NO_NARRATOR, 409);
    const more = part + 1 < pieces.length;
    try {
      return sound(c, await speak(voice.service, voice.voice, piece, c.req.raw.signal, builtin), more);
    } catch (err) {
      // A person was given a custom voice, and Google no
      // longer keeps it: it ran out after its year, or was deleted somewhere
      // else. Their lines are read in the Narrator's voice, as they are when a
      // whole voice service is gone. Any other refusal is said as it is.
      const gone = theirs && err instanceof ServiceRefused && err.answered === 404 && isCustomVoiceId(voice.voice);
      const other = narrator && !(narrator.service.id === voice.service.id && narrator.voice === voice.voice) ? narrator : null;
      // The piece was cut for a voice service. Cerberus's own voice is not handed one that long.
      if (!gone || !other || (other.service.kind === "builtin" && piece.length > BUILTIN_PIECE_MAX)) throw err;
      return sound(c, await speak(other.service, other.voice, piece, c.req.raw.signal, builtin), more);
    }
  });
}
