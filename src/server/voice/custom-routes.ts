// The addresses for custom voices, the ones a person made themselves and Google keeps: listing them,
// making one from a description or from a recording, and having Google stop
// keeping one.
//
// All of it happens at the PC only. It works with the saved key, a voice made
// may count against the person's plan with Google, and one that is deleted
// cannot be had back. Another device picks such a voice like any other, from
// the list every voice service gives, and that is all it does with them.

import type { Context, Handler, Hono } from "hono";
import { CUSTOM_VOICES_MOST, CUSTOM_VOICE_DESCRIPTION_MAX, CUSTOM_VOICE_NAME_MAX, type MadeVoice, type CustomVoicesView, type VoicesView } from "../../shared/voice.ts";
import type { AppDb } from "../db/appdb.ts";
import { UserError } from "../errors.ts";
import { deleteCustomVoice, describeVoice, listCustomVoices, recordVoice } from "./custom.ts";
import { forgetSpoken } from "./speak.ts";
import { getVoiceJob, getVoiceService, setVoiceJob, type VoiceService } from "./store.ts";

export interface CustomVoiceRouteDeps {
  app: AppDb;
  /** Wraps what only the PC's own door does. */
  atPc: (handler: Handler) => Handler;
  id: (c: Context, name: string) => number;
  /** How voices stand, as the screen is told after a change. */
  view: () => VoicesView;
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
  if (v.length > max) throw new UserError(`"${key}" is too long.`, 413);
  return v;
}

/** A recording as the page sends it: at most this many letters of text standing for its bytes. */
const CLIP_TEXT_MAX = 6 * 1024 * 1024;

export function customVoiceRoutes(hono: Hono, deps: CustomVoiceRouteDeps): void {
  const { app, atPc, id, view } = deps;

  const google = (c: Context): VoiceService => {
    const service = getVoiceService(app, id(c, "id"));
    if (!service) throw new UserError("That voice service doesn't exist.", 404);
    if (service.kind !== "google") throw new UserError("Only Google's voice service keeps custom voices.", 409);
    return service;
  };

  const custom = async (service: VoiceService, signal: AbortSignal): Promise<CustomVoicesView> => ({ voices: await listCustomVoices(service, signal), most: CUSTOM_VOICES_MOST });

  hono.get(
    "/api/voices/services/:id/custom",
    atPc(async (c) => c.json(await custom(google(c), c.req.raw.signal))),
  );

  // A voice from a sentence or two about how it should sound. Google keeps it from the moment it is made.
  hono.post(
    "/api/voices/services/:id/custom/described",
    atPc(async (c) => {
      const service = google(c);
      const b = await read(c);
      const made: MadeVoice = await describeVoice(service, { name: text(b, "name", CUSTOM_VOICE_NAME_MAX * 2), description: text(b, "description", CUSTOM_VOICE_DESCRIPTION_MAX * 2) }, c.req.raw.signal);
      return c.json(made);
    }),
  );

  // A voice from a recording. The screen shows whose voice it may be and what
  // is said to agree, and sends "agreed" with the button under that.
  hono.post(
    "/api/voices/services/:id/custom/recorded",
    atPc(async (c) => {
      const service = google(c);
      const b = await read(c);
      if (b.agreed !== true) throw new UserError("Say first that this is your own voice, or the voice of an adult who is with you and agrees.");
      const made: MadeVoice = await recordVoice(
        service,
        { name: text(b, "name", CUSTOM_VOICE_NAME_MAX * 2), sample: text(b, "sample", CLIP_TEXT_MAX), consent: text(b, "consent", CLIP_TEXT_MAX) },
        c.req.raw.signal,
      );
      return c.json(made);
    }),
  );

  // Google stops keeping the voice. The Narrator, if it was read in it, has no voice until another is picked;
  // a person who was read in it is read in the Narrator's voice from then on.
  hono.delete(
    "/api/voices/services/:id/custom/:voice",
    atPc(async (c) => {
      const service = google(c);
      const voice = c.req.param("voice") ?? "";
      await deleteCustomVoice(service, voice, c.req.raw.signal);
      const job = getVoiceJob(app);
      if (job.narrator?.service === service.id && job.narrator.voice === voice) setVoiceJob(app, { ...job, narrator: null });
      forgetSpoken();
      // The list of what is left is asked for again by the screen: the voice is gone whether or not Google answers that.
      return c.json(view());
    }),
  );
}
