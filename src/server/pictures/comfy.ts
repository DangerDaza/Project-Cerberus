// Talking to ComfyUI, wherever it runs: this PC, or another computer whose
// address was typed in Settings. Only this server ever asks it anything, so
// a phone can have a picture drawn without ComfyUI being open to the phone.
//
// What goes wrong is said in plain words, and never with the address: the
// same words are shown on a phone, which is not told where ComfyUI is.

import type { ComfyFiles, ComfyTest, Graph } from "../../shared/pictures.ts";
import { UserError } from "../errors.ts";
import { pictureKind, type PictureKind } from "../picture.ts";

/** A picture that takes longer than this is given up on. */
const LONGEST_MS = 10 * 60_000;
const ASK_MS = 15_000;
const LOOK_EVERY_MS = 700;
const PICTURE_MOST = 24 * 1024 * 1024;
/** Looks in a row that find a picture neither waiting nor finished before it counts as lost. */
const LOST_AFTER = 4;

const AWAY = "ComfyUI isn't answering. Check that it is running, and that the address in Settings, under Pictures, is the right one.";

export interface Drawn {
  bytes: Uint8Array;
  mime: PictureKind;
}

/** The address as it is kept: with http:// in front if it was left out, and no slash at the end. Throws in plain words. */
export function comfyAddress(typed: string): string {
  const text = typed.trim();
  if (!text) return "";
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `http://${text}`);
  } catch {
    throw new UserError("That is not an address. It looks like http://127.0.0.1:8188.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new UserError("The address should start with http:// or https://.");
  if (url.username || url.password) throw new UserError("Leave the name and password out of the address.");
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const words = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const short = (v: string): string => (v.length > 300 ? `${v.slice(0, 299)}…` : v);

export class Comfy {
  private readonly address: string;
  private readonly lookEvery: number;

  constructor(address: string, lookEvery = LOOK_EVERY_MS) {
    this.address = address;
    this.lookEvery = lookEvery;
  }

  private async fetch(path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
    const limit = AbortSignal.timeout(ASK_MS);
    try {
      return await fetch(`${this.address}${path}`, { ...init, redirect: "error", signal: signal ? AbortSignal.any([signal, limit]) : limit });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new UserError(AWAY, 502);
    }
  }

  private async json(path: string, init?: RequestInit, signal?: AbortSignal): Promise<Record<string, unknown>> {
    const res = await this.fetch(path, init, signal);
    const body: unknown = await res.json().catch(() => {
      if (signal?.aborted) throw signal.reason;
      return null;
    });
    if (!res.ok || body === null) throw new UserError(res.ok || res.status === 404 ? "Something answers at that address, but it isn't ComfyUI." : `ComfyUI answered with an error (${res.status}).`, 502);
    return obj(body);
  }

  private post(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
    return this.fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, signal);
  }

  /** Whether it is there, and which version it is. */
  async test(): Promise<ComfyTest> {
    const started = Date.now();
    try {
      const system = obj((await this.json("/system_stats")).system);
      if (!("comfyui_version" in system) && !("python_version" in system)) return { ok: false, error: "Something answers at that address, but it isn't ComfyUI." };
      return { ok: true, version: words(system.comfyui_version), ms: Date.now() - started };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  /** What one kind of step takes, or null when this ComfyUI has no such step. */
  private async step(name: string): Promise<Record<string, unknown> | null> {
    const info = obj((await this.json(`/object_info/${encodeURIComponent(name)}`))[name]);
    if (Object.keys(info).length === 0) return null;
    const input = obj(info.input);
    return { ...obj(input.optional), ...obj(input.required) };
  }

  async files(): Promise<ComfyFiles> {
    const [model, clip, vae] = await Promise.all([this.step("UNETLoader"), this.step("CLIPLoader"), this.step("VAELoader")]);
    return { models: choices(model?.unet_name) ?? [], clips: choices(clip?.clip_name) ?? [], vaes: choices(vae?.vae_name) ?? [] };
  }

  /** What a workflow asks for that this ComfyUI does not have, each as a sentence. */
  async missing(graph: Graph): Promise<string[]> {
    const out = new Set<string>();
    const kinds = [...new Set(Object.values(graph).map((s) => s.class_type))];
    const known = new Map(await Promise.all(kinds.map(async (k) => [k, await this.step(k)] as const)));
    for (const { class_type, inputs } of Object.values(graph)) {
      const takes = known.get(class_type);
      if (!takes) {
        out.add(`It has no step called ${class_type}.`);
        continue;
      }
      for (const [key, value] of Object.entries(inputs)) {
        const list = choices(takes[key]);
        if (list && typeof value === "string" && !list.includes(value)) out.add(`${class_type} has no ${value}.`);
      }
    }
    return [...out];
  }

  /**
   * Draws one picture. `onWhere` hears how many are ahead of it, and null once
   * it is being drawn. Stopped through `signal`, it is taken off ComfyUI too.
   */
  async draw(graph: Graph, signal: AbortSignal, onWhere: (ahead: number | null) => void = () => {}): Promise<Drawn> {
    const until = AbortSignal.any([signal, AbortSignal.timeout(LONGEST_MS)]);
    const res = await this.post("/prompt", { prompt: graph, client_id: "cerberus" }, until);
    const answer = obj(await res.json().catch(() => null));
    const id = words(answer.prompt_id);
    if (!res.ok || !id) throw new UserError(refusalWords(answer, res.status), 502);
    try {
      return await this.wait(id, until, onWhere);
    } catch (err) {
      if (!until.aborted) throw err;
      await this.takeOff(id);
      if (signal.aborted) throw err;
      throw new UserError("ComfyUI took more than ten minutes over the picture, so it was given up on.", 504);
    }
  }

  private async wait(id: string, signal: AbortSignal, onWhere: (ahead: number | null) => void): Promise<Drawn> {
    let lost = 0;
    let silent = 0;
    for (;;) {
      await pause(this.lookEvery, signal);
      try {
        const done = obj((await this.json(`/history/${encodeURIComponent(id)}`, {}, signal))[id]);
        if (Object.keys(done).length > 0) return await this.take(done, signal);
        const queue = await this.json("/queue", {}, signal);
        const running = ids(queue.queue_running);
        const waiting = ids(queue.queue_pending);
        silent = 0;
        if (running.includes(id)) {
          lost = 0;
          onWhere(null);
        } else if (waiting.includes(id)) {
          lost = 0;
          onWhere(running.length + waiting.indexOf(id));
        } else if (++lost >= LOST_AFTER) {
          throw new Finished("ComfyUI has lost the picture. It may have been started again. Try once more.");
        }
      } catch (err) {
        // A busy ComfyUI can miss a question while it loads a model. Only a long silence counts.
        if (signal.aborted || err instanceof Finished || ++silent >= 8) throw err;
      }
    }
  }

  private async take(done: Record<string, unknown>, signal: AbortSignal): Promise<Drawn> {
    const status = obj(done.status);
    if (status.status_str === "error") throw new Finished(errorWords(status.messages));
    const all = Object.values(obj(done.outputs)).flatMap((o) => (Array.isArray(obj(o).images) ? (obj(o).images as unknown[]).map(obj) : []));
    // A workflow can show pictures on its way to the one it saves.
    const image = all.filter((i) => i.type === "output").at(-1) ?? all.at(-1);
    if (!image) throw new Finished("ComfyUI finished, but the workflow saved no picture. It needs a Save Image step.");
    const where = new URLSearchParams({ filename: words(image.filename), subfolder: words(image.subfolder), type: words(image.type) || "output" });
    // Asked for as a WebP first, which is a tenth of the size. An older ComfyUI sends the file as it is.
    for (const how of ["&preview=webp%3B90", ""]) {
      const res = await this.fetch(`/view?${where.toString()}${how}`, {}, signal);
      if (!res.ok || Number(res.headers.get("content-length") ?? 0) > PICTURE_MOST) {
        await res.body?.cancel();
        continue;
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      const mime = pictureKind(bytes);
      if (mime && bytes.length <= PICTURE_MOST) return { bytes, mime };
    }
    throw new Finished("ComfyUI drew something, but what it sent is not a picture Cerberus can show.");
  }

  /** Takes a picture of ours off ComfyUI, waiting or half drawn. Nobody else's is touched. */
  private async takeOff(id: string): Promise<void> {
    try {
      await this.post("/queue", { delete: [id] });
      const queue = await this.json("/queue");
      if (ids(queue.queue_running).includes(id)) await this.post("/interrupt", { prompt_id: id });
    } catch {
      // It is gone, or will finish a picture nobody fetches.
    }
  }
}

/** An end that looking again would not change. */
class Finished extends UserError {
  constructor(message: string) {
    super(message, 502);
  }
}

/** The list a setting is chosen from, in either of the two forms ComfyUI writes it. */
function choices(spec: unknown): string[] | null {
  if (!Array.isArray(spec)) return null;
  const list: unknown = Array.isArray(spec[0]) ? spec[0] : spec[0] === "COMBO" ? obj(spec[1]).options : null;
  return Array.isArray(list) ? list.filter((v): v is string => typeof v === "string") : null;
}

/** The ids in one of ComfyUI's two lists. Each entry is [number, id, ...]. */
function ids(list: unknown): string[] {
  return Array.isArray(list) ? list.map((e) => (Array.isArray(e) ? words(e[1]) : "")).filter(Boolean) : [];
}

function refusalWords(answer: Record<string, unknown>, status: number): string {
  const each = Object.values(obj(answer.node_errors)).flatMap((n) => {
    const errors = obj(n).errors;
    return Array.isArray(errors) ? errors.map((e) => [words(obj(e).message), words(obj(e).details)].filter(Boolean).join(": ")) : [];
  });
  const why = each.length > 0 ? [...new Set(each)].slice(0, 3).join(". ") : words(obj(answer.error).message) || words(answer.error);
  return why ? `ComfyUI would not take the workflow. ${short(why)}` : `ComfyUI would not take the workflow (${status}).`;
}

function errorWords(messages: unknown): string {
  const list = Array.isArray(messages) ? (messages as unknown[]) : [];
  const of = (name: string): Record<string, unknown> | undefined => {
    const m = list.find((e) => Array.isArray(e) && e[0] === name);
    return Array.isArray(m) ? obj(m[1]) : undefined;
  };
  if (of("execution_interrupted")) return "The picture was stopped in ComfyUI.";
  const err = of("execution_error");
  const why = words(err?.exception_message);
  if (/out of memory|allocation on device/i.test(`${why} ${words(err?.exception_type)}`)) return "The graphics card ran out of memory over the picture. Close what else is using it, or draw it another way.";
  return why ? `ComfyUI stopped at ${words(err?.node_type) || "a step"}: ${short(why)}` : "ComfyUI could not draw the picture. Its own window says why.";
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((done, stop) => {
    if (signal.aborted) return stop(signal.reason as Error);
    const over = (): void => {
      clearTimeout(timer);
      stop(signal.reason as Error);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", over);
      done();
    }, ms);
    signal.addEventListener("abort", over, { once: true });
  });
}
