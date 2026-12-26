// A pretend voice service for tests. One small server answers the way each of
// the three kinds of real service does, records everything it was sent, and
// can be told to fail. No test ever reaches a real voice service.

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface Heard {
  method: string;
  /** The address asked for, with anything after the question mark. */
  url: string;
  headers: IncomingMessage["headers"];
  body: Record<string, unknown>;
}

export interface FakeVoice {
  url: string;
  requests: Heard[];
  /** Only the requests that asked for something to be said. */
  spoken(): Heard[];
  /** Every text that was sent to be said, in order. */
  texts(): string[];
  /** The next request is answered with this, whatever it asks. */
  failNext(status: number, body: string, type?: string): void;
  /** The Custom voices that Google's stand-in keeps right now. */
  custom(): FakeCustomVoice[];
  close(): Promise<void>;
}

/** A voice as Google's stand-in keeps it. "prebuilt" is one that comes with the service. */
export interface FakeCustomVoice {
  id: string;
  type: "prompted" | "replicated" | "prebuilt";
  display_name: string;
  expire_time?: string;
}

export interface FakeVoiceOptions {
  /** The key every request has to carry. Left out, any or none will do. */
  key?: string;
  /** Voices the ElevenLabs way, handed out a page at a time. */
  elevenVoices?: { voice_id: string; name: string; category?: string; labels?: Record<string, string> }[];
  elevenPageSize?: number;
  /** Voices the way a voice program on a PC lists them. Null: it keeps no list. */
  programVoices?: unknown[] | null;
  /** How Google's stand-in sends its sound: as a whole file, or as bare sound with only a label. */
  google?: "wav" | "bare";
  /** Custom voices that Google's stand-in keeps from the start. */
  customVoices?: FakeCustomVoice[];
  /** How it spells what it answers about them: display_name, or displayName. */
  customSpelling?: "snake" | "camel";
  /** How many of them it hands out to a page. */
  customPageSize?: number;
  /** What comes with a voice it makes from a description: a sample as a file, as bare sound, or none. */
  customSample?: "wav" | "bare" | "none";
  /** How many it keeps at most. */
  customMost?: number;
  /** It finds that the two recordings are not of one person, and makes no voice from them. */
  refuseConsent?: boolean;
}

/** The start of an MP3 file, with a little after it. */
export const MP3 = Uint8Array.from([0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

/** A sound file that holds four samples of nothing. */
export function tinyWav(): Uint8Array {
  const pcm = new Uint8Array(8);
  const out = new Uint8Array(44 + pcm.length);
  const view = new DataView(out.buffer);
  const text = (at: number, s: string): void => {
    for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + pcm.length, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 24000, true);
  view.setUint32(28, 48000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, pcm.length, true);
  return out;
}

const SPEAKS = [/^\/v1\/text-to-speech\//, /^\/v1beta\/interactions$/, /^\/v1\/audio\/speech$/];

export async function fakeVoice(opts: FakeVoiceOptions = {}): Promise<FakeVoice> {
  const requests: Heard[] = [];
  const own: FakeCustomVoice[] = (opts.customVoices ?? []).map((v) => ({ ...v }));
  let madeCount = 0;
  /** A voice the way the stand-in answers it, in whichever spelling it was told to use. */
  const shown = (v: FakeCustomVoice, extra: Record<string, unknown> = {}): Record<string, unknown> =>
    opts.customSpelling === "camel"
      ? { id: v.id, type: v.type, displayName: v.display_name, ...(v.expire_time ? { expireTime: v.expire_time } : {}), ...extra }
      : { id: v.id, type: v.type, display_name: v.display_name, ...(v.expire_time ? { expire_time: v.expire_time } : {}), ...extra };
  let failing: { status: number; body: string; type: string } | null = null;
  const json = (res: ServerResponse, status: number, value: unknown): void => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(value));
  };
  const bytes = (res: ServerResponse, type: string, value: Uint8Array): void => {
    res.writeHead(200, { "content-type": type, "content-length": String(value.length) });
    res.end(value);
  };

  const answer = (req: Heard, res: ServerResponse): void => {
    if (failing) {
      const f = failing;
      failing = null;
      res.writeHead(f.status, { "content-type": f.type });
      res.end(f.body);
      return;
    }
    const url = new URL(req.url, "http://voice.test");
    const path = url.pathname;

    // ---- ElevenLabs ----
    if (path.startsWith("/v1/text-to-speech/") || path === "/v2/voices") {
      if (opts.key !== undefined && req.headers["xi-api-key"] !== opts.key) return json(res, 401, { detail: { status: "invalid_api_key", message: "Invalid API key" } });
      if (path === "/v2/voices") {
        const all = opts.elevenVoices ?? [];
        const size = opts.elevenPageSize ?? 100;
        const from = Number(url.searchParams.get("next_page_token") ?? "0");
        const page = all.slice(from, from + size);
        const more = from + size < all.length;
        return json(res, 200, { voices: page, has_more: more, total_count: all.length, next_page_token: more ? String(from + size) : null });
      }
      return bytes(res, "audio/mpeg", MP3);
    }

    // ---- Google ----
    if (path.startsWith("/v1beta/")) {
      if (opts.key !== undefined && req.headers["x-goog-api-key"] !== opts.key) return json(res, 400, { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } });
      if (path === "/v1beta/models") return json(res, 200, { models: [{ name: "models/gemini-3.8-flash-tts" }] });

      // Custom voices: listed, made and deleted.
      if (path === "/v1beta/voices" && req.method === "GET") {
        const types = url.searchParams.getAll("type");
        const all = own.filter((v) => types.length === 0 || types.includes(v.type));
        const size = Math.min(Number(url.searchParams.get("page_size") ?? "50"), opts.customPageSize ?? 1000);
        const from = Number(url.searchParams.get("page_token") ?? "0");
        const more = from + size < all.length;
        const page = all.slice(from, from + size).map((v) => shown(v));
        return json(res, 200, opts.customSpelling === "camel" ? { voices: page, nextPageToken: more ? String(from + size) : "" } : { voices: page, next_page_token: more ? String(from + size) : "" });
      }
      if (path === "/v1beta/voices" && req.method === "POST") {
        const asked = (req.body.voice ?? {}) as Record<string, unknown>;
        const name = typeof asked.display_name === "string" ? asked.display_name : "";
        if (own.filter((v) => v.type !== "prebuilt").length >= (opts.customMost ?? 200)) {
          return json(res, 429, { error: { code: 429, message: "The project exceeded its active stored voice quota.", status: "RESOURCE_EXHAUSTED" } });
        }
        if (asked.type === "prompted") {
          if (req.body.store !== true) return json(res, 400, { error: { code: 400, message: "store must be true for prompted voices.", status: "INVALID_ARGUMENT" } });
          const prompted = (asked.prompted ?? {}) as Record<string, unknown>;
          if (typeof prompted.input !== "string" || !prompted.input) return json(res, 400, { error: { code: 400, message: "prompted.input is required.", status: "INVALID_ARGUMENT" } });
          const voice: FakeCustomVoice = { id: `voice_made${++madeCount}`, type: "prompted", display_name: name, expire_time: "2027-12-26T17:00:00Z" };
          own.push(voice);
          const sample =
            opts.customSample === "none"
              ? {}
              : opts.customSample === "bare"
                ? { mime_type: "audio/l16;rate=24000", data: Buffer.from(new Uint8Array(8)).toString("base64") }
                : { mime_type: "audio/wav", data: Buffer.from(tinyWav()).toString("base64") };
          const key = opts.customSpelling === "camel" ? "sampleAudio" : "sample_audio";
          return json(res, 200, shown(voice, opts.customSample === "none" ? {} : { [key]: sample }));
        }
        if (asked.type === "replicated") {
          const clips = (asked.replicated ?? {}) as Record<string, { mime_type?: unknown; data?: unknown } | undefined>;
          const whole = (clip: { mime_type?: unknown; data?: unknown } | undefined): boolean => clip?.mime_type === "audio/wav" && typeof clip.data === "string" && clip.data.length > 0;
          if (!whole(clips.source_audio) || !whole(clips.consent_audio)) return json(res, 400, { error: { code: 400, message: "source_audio and consent_audio are required.", status: "INVALID_ARGUMENT" } });
          if (opts.refuseConsent) return json(res, 400, { error: { code: 400, message: "The consent audio does not match the reference speaker.", status: "INVALID_ARGUMENT" } });
          const voice: FakeCustomVoice = { id: `voice_made${++madeCount}`, type: "replicated", display_name: name, expire_time: "2027-12-26T17:00:00Z" };
          own.push(voice);
          return json(res, 200, shown(voice));
        }
        return json(res, 400, { error: { code: 400, message: "Unknown voice type.", status: "INVALID_ARGUMENT" } });
      }
      if (path.startsWith("/v1beta/voices/") && req.method === "DELETE") {
        const id = decodeURIComponent(path.slice("/v1beta/voices/".length));
        const at = own.findIndex((v) => v.id === id && v.type !== "prebuilt");
        if (at < 0) return json(res, 404, { error: { code: 404, message: "Voice not found.", status: "NOT_FOUND" } });
        own.splice(at, 1);
        return json(res, 200, {});
      }

      if (path === "/v1beta/interactions") {
        // A custom voice is only read while it is kept.
        const config = (req.body.generation_config ?? {}) as { speech_config?: { voice?: unknown }[] };
        const asked = config.speech_config?.[0]?.voice;
        if (typeof asked === "string" && asked.startsWith("voice_") && !own.some((v) => v.id === asked)) {
          return json(res, 404, { error: { code: 404, message: "Voice not found.", status: "NOT_FOUND" } });
        }
        const sound = opts.google === "bare" ? { type: "audio", mime_type: "audio/l16;rate=24000", data: Buffer.from(new Uint8Array(8)).toString("base64") } : { type: "audio", mime_type: "audio/wav", data: Buffer.from(tinyWav()).toString("base64") };
        return json(res, 200, { id: "int_1", status: "completed", steps: [{ type: "user_input" }, { type: "model_output", content: [sound] }] });
      }
    }

    // ---- a voice program, the OpenAI way ----
    if (path.startsWith("/v1/")) {
      if (opts.key !== undefined && req.headers.authorization !== `Bearer ${opts.key}`) return json(res, 401, { error: { message: "Incorrect API key provided." } });
      if (path === "/v1/audio/speech") return bytes(res, "audio/mpeg", MP3);
      if (path === "/v1/audio/voices") {
        if (opts.programVoices === null || opts.programVoices === undefined) return json(res, 404, { detail: "Not Found" });
        return json(res, 200, { voices: opts.programVoices });
      }
      if (path === "/v1/models") return json(res, 200, { data: [{ id: "kokoro" }] });
    }
    json(res, 404, { detail: "Not Found" });
  };

  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as Record<string, unknown>;
      } catch {
        // leave empty
      }
      const heard: Heard = { method: req.method ?? "", url: req.url ?? "", headers: req.headers, body };
      requests.push(heard);
      answer(heard, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const spoken = (): Heard[] => requests.filter((r) => r.method === "POST" && SPEAKS.some((p) => p.test(r.url.split("?")[0]!)));
  const textOf = (r: Heard): string => {
    if (typeof r.body.text === "string") return r.body.text;
    if (typeof r.body.input === "string") return r.body.input;
    const input = r.body.input as { content?: { text?: string }[] }[] | undefined;
    return input?.[0]?.content?.[0]?.text ?? "";
  };
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    spoken,
    texts: () => spoken().map(textOf),
    failNext(status, body, type = "application/json") {
      failing = { status, body, type };
    },
    custom: () => own.map((v) => ({ ...v })),
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
