// What the screen asks the server about voices. Sound comes back as it is;
// everything else is the usual questions and answers.

import type { BuiltinTryResult, CustomVoicesView, MadeVoice, PersonVoices, VoiceJob, VoiceOption, VoicePick, VoiceServiceInput, VoiceTestResult, VoicesView } from "../../shared/voice.ts";
import { ApiError, SIGN_IN_EVENT, call } from "../api.ts";

const worldPath = (worldId: string): string => `/api/worlds/${encodeURIComponent(worldId)}`;

/** One piece of sound, and whether the paragraph it came from has more to say. Null sound: there was nothing to say. */
export interface Heard {
  sound: Blob | null;
  more: boolean;
}

/** Asks for sound. A failure comes back as the sentence the server gave. */
async function sound(path: string, body: unknown, signal: AbortSignal): Promise<Heard> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new ApiError("Cerberus isn't answering, so nothing could be read aloud.", 0);
  }
  if (!res.ok) {
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      // Not an answer of Cerberus's own: the sentence below stands in.
    }
    if (res.status === 401 && json && typeof json === "object" && "signIn" in json) window.dispatchEvent(new Event(SIGN_IN_EVENT));
    const message = json && typeof json === "object" && "error" in json && typeof json.error === "string" ? json.error : `Cerberus answered with an error (${res.status}), so nothing could be read aloud.`;
    throw new ApiError(message, res.status);
  }
  const more = res.headers.get("x-cerberus-more") === "1";
  if (res.status === 204) return { sound: null, more };
  const blob = await res.blob();
  return { sound: blob.size > 0 ? blob : null, more };
}

export const voiceApi = {
  view: () => call<VoicesView>("GET", "/api/voices"),
  /** Only what is sent changes. */
  setJob: (change: Partial<VoiceJob>) => call<VoicesView>("PUT", "/api/voices", change),

  createService: (input: VoiceServiceInput) => call<VoicesView>("POST", "/api/voices/services", input),
  updateService: (id: number, input: VoiceServiceInput) => call<VoicesView>("PUT", `/api/voices/services/${id}`, input),
  deleteService: (id: number) => call<VoicesView>("DELETE", `/api/voices/services/${id}`),
  testService: (input: VoiceServiceInput & { id?: number }) => call<VoiceTestResult>("POST", "/api/voices/services/test", input),
  options: (serviceId: number) => call<{ voices: VoiceOption[] }>("GET", `/api/voices/services/${serviceId}/voices`),

  /** The custom voices Google keeps under one voice service's key. At the PC only. */
  customVoices: (serviceId: number) => call<CustomVoicesView>("GET", `/api/voices/services/${serviceId}/custom`),
  /** Has Google make a voice from a sentence or two about how it should sound. Google keeps it from then on. */
  describeVoice: (serviceId: number, input: { name: string; description: string }) => call<MadeVoice>("POST", `/api/voices/services/${serviceId}/custom/described`, input),
  /** Has Google make a voice from a recording and the spoken agreement. Sent only by the button under whose voice it may be. */
  recordVoice: (serviceId: number, input: { name: string; sample: string; consent: string }) =>
    call<MadeVoice>("POST", `/api/voices/services/${serviceId}/custom/recorded`, { ...input, agreed: true }),
  /** Has Google stop keeping a custom voice. It cannot be had back. */
  deleteCustomVoice: (serviceId: number, voice: string) => call<VoicesView>("DELETE", `/api/voices/services/${serviceId}/custom/${encodeURIComponent(voice)}`),

  /** Starts the download of Cerberus's own voice. Sent only by the button under what its makers forbid. */
  fetchOwn: () => call<VoicesView>("POST", "/api/voices/builtin/fetch", { agreed: true }),
  /** Has it read one fixed line, to see that it works and how fast. */
  tryOwn: () => call<BuiltinTryResult>("POST", "/api/voices/builtin/try", {}),
  removeOwn: () => call<VoicesView>("DELETE", "/api/voices/builtin"),

  personVoices: (worldId: string) => call<{ voices: PersonVoices }>("GET", `${worldPath(worldId)}/voices`),
  setPersonVoice: (worldId: string, personId: number, pick: VoicePick | null) =>
    call<{ voices: PersonVoices }>("PUT", `${worldPath(worldId)}/people/${personId}/voice`, { pick }),

  /** One voice saying the one fixed sentence. */
  sample: (pick: VoicePick, signal: AbortSignal) => sound("/api/voices/sample", pick, signal),
  /** One paragraph of a reply, or one piece of a long one. The words are the server's: only where they are is sent. */
  speak: (worldId: string, storyId: number, message: number, block: number, part: number, signal: AbortSignal) =>
    sound(`${worldPath(worldId)}/stories/${storyId}/speak`, { message, block, part }, signal),
};
