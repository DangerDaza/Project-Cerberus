// A pretend ComfyUI for tests. It answers the way the real one does, keeps
// every workflow it was given, and draws nothing: every picture is one small
// file. No test ever asks a real ComfyUI for anything.

import { createServer } from "node:http";
import { deflateSync } from "node:zlib";

/** A plain PNG of any size, so that a page lays it out as it would a real one. */
export function flatPng(width, height, shade = 120) {
  const crcOf = (buf) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crcOf(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  const row = Buffer.alloc(width + 1, shade);
  row[0] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const FILES = {
  UNETLoader: { unet_name: ["sdxl.safetensors", "anima\\anima_baseV10.safetensors", "moss_image_sft_int8_convrot.safetensors"], weight_dtype: ["default"] },
  CLIPLoader: { clip_name: ["qwen_3_06b_base.safetensors", "qwen3.5_9b_w4a8_gptq.safetensors"], type: ["stable_diffusion", "moss_image"], device: ["default", "cpu"] },
  VAELoader: { vae_name: ["qwen_image_vae.safetensors", "flux2-vae_small.safetensors"] },
  KSampler: { sampler_name: ["euler", "er_sde"], scheduler: ["simple"] },
};
const STEPS = new Set([...Object.keys(FILES), "CLIPTextEncode", "EmptyLatentImage", "EmptyFlux2LatentImage", "VAEDecode", "SaveImage"]);

/** `hold`: pictures wait until `release()` is called. `looks`: how many times it is asked before one is done. */
export async function fakeComfy({ hold = false, looks = 1, port = 0 } = {}) {
  const state = { graphs: [], deleted: [], interrupted: [], asked: [], hold, looks, refuse: null, breaks: null, forget: false };
  const jobs = new Map();
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    state.asked.push(`${req.method} ${url.pathname}`);
    const say = (body, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    let text = "";
    req.on("data", (d) => (text += d));
    req.on("end", () => {
      const body = text ? JSON.parse(text) : {};
      const [, first, second] = url.pathname.split("/");
      if (first === "system_stats") return say({ system: { comfyui_version: "0.42.1", python_version: "3.12" }, devices: [] });
      if (first === "object_info") {
        const name = decodeURIComponent(second);
        if (!STEPS.has(name)) return say({});
        const required = Object.fromEntries(Object.entries(FILES[name] ?? {}).map(([k, v]) => [k, k === "vae_name" ? ["COMBO", { options: v }] : [v, {}]]));
        return say({ [name]: { input: { required } } });
      }
      if (first === "prompt") {
        if (state.refuse) return say(state.refuse, 400);
        const id = `job-${state.graphs.length + 1}`;
        state.graphs.push(body.prompt);
        jobs.set(id, { left: state.looks, done: false });
        return say({ prompt_id: id, number: state.graphs.length });
      }
      if (first === "history") {
        const job = jobs.get(second);
        if (!job || state.forget) return say({});
        if (!job.done && !state.hold && --job.left <= 0) job.done = true;
        if (!job.done) return say({});
        if (state.breaks) return say({ [second]: { status: { status_str: "error", completed: false, messages: [["execution_start", {}], ["execution_error", state.breaks]] }, outputs: {} } });
        const images = [
          { filename: "peek.png", subfolder: "", type: "temp" },
          { filename: "picture_00001_.png", subfolder: "cerberus", type: "output" },
        ];
        return say({ [second]: { status: { status_str: "success", completed: true, messages: [] }, outputs: { 9: { images: [images[1]] }, 10: { images: [images[0]] } } } });
      }
      if (first === "queue" && req.method === "POST") {
        for (const id of body.delete ?? []) {
          state.deleted.push(id);
          if ([...jobs.keys()].filter((k) => !jobs.get(k).done)[0] !== id) jobs.delete(id);
        }
        return say({});
      }
      if (first === "queue") {
        const open = state.forget ? [] : [...jobs].filter(([, j]) => !j.done).map(([id], n) => [n, id, {}, {}, []]);
        return say({ queue_running: open.slice(0, 1), queue_pending: open.slice(1) });
      }
      if (first === "interrupt") {
        state.interrupted.push(body.prompt_id);
        jobs.delete(body.prompt_id);
        return say({});
      }
      if (first === "view") {
        if (url.searchParams.get("filename") !== "picture_00001_.png") return say({}, 404);
        const size = Object.values(state.graphs.at(-1) ?? {}).find((s) => s.class_type.startsWith("Empty"))?.inputs ?? { width: 64, height: 64 };
        res.writeHead(200, { "content-type": "image/png" });
        return res.end(flatPng(size.width, size.height, 90 + ((state.graphs.length * 40) % 120)));
      }
      return say({}, 404);
    });
  });
  await new Promise((done) => server.listen(port, "127.0.0.1", done));
  return Object.assign(state, {
    url: `http://127.0.0.1:${server.address().port}`,
    release: () => (state.hold = false),
    close: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(done);
      }),
  });
}
