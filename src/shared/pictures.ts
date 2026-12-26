// Pictures drawn by ComfyUI: what a way to draw is, the workflows Cerberus
// brings for Moss Image and Anima, and how a workflow is made ready for one
// picture. Nothing here asks anything of a network.
//
// ComfyUI is a program for running picture models on your own graphics card.
// It takes a workflow: a list of steps as JSON. Cerberus fills in the words,
// the size and a number to start from, and hands it over.

export const WAY_KINDS = ["anima", "moss", "own"] as const;
export type WayKind = (typeof WAY_KINDS)[number];

export const WAY_KIND_LABEL: Record<WayKind, string> = {
  anima: "Anima",
  moss: "Moss Image",
  own: "A workflow of my own",
};

/** One way to draw: a model with its files, or a whole workflow. */
export interface Way {
  id: string;
  name: string;
  kind: WayKind;
  /** The names of its files as ComfyUI lists them. */
  model: string;
  clip: string;
  vae: string;
  /** For a workflow of one's own: the JSON that ComfyUI's "Export (API)" writes. */
  workflow: string;
  /** Put in front of every description: the style. */
  before: string;
  /** What to keep out of the picture. */
  avoid: string;
}

export type WayInput = Omit<Way, "id">;

/** What is chosen, apart from the address and the ways themselves. */
export interface PictureJob {
  /** The way portraits are drawn, by its id. */
  portrait: string;
  /** The way scenes are drawn, by its id. */
  scene: string;
  /** A scene is drawn by itself after this many replies. 0: only when asked. */
  every: number;
}

export const EVERY_CHOICES = [0, 1, 3, 5, 8, 12] as const;

export interface PicturesView {
  /** True once an address is saved. Until then nothing about drawing shows anywhere but in Settings. */
  on: boolean;
  /** Where ComfyUI answers. Always empty on another device. */
  address: string;
  /** On another device each way has its id, name and kind and nothing else. */
  ways: Way[];
  job: PictureJob;
}

/** What asking ComfyUI how it is came to. */
export type ComfyTest = { ok: true; version: string; ms: number } | { ok: false; error: string };

/** The files ComfyUI has, by what they are for. */
export interface ComfyFiles {
  models: string[];
  clips: string[];
  vaes: string[];
}

/** What a way still lacks in the ComfyUI it is set to. Nothing in the list: it is ready. */
export interface WayCheck {
  missing: string[];
}

export type DrawState = "words" | "waiting" | "drawing" | "done" | "failed";

/** A portrait on its way. Held in memory only, until it is saved with the person. */
export interface PortraitJob {
  id: string;
  state: DrawState;
  /** How many pictures are ahead of it in ComfyUI. */
  ahead: number;
  error: string;
}

/** A picture kept under a reply. Its bytes have an address of their own. */
export interface ScenePicture {
  id: number;
  messageId: number;
  /** What it was drawn from. */
  words: string;
  /** The name of the way it was drawn. */
  way: string;
  width: number;
  height: number;
  /** Whether the one it took the place of can be put back. */
  before: boolean;
}

/** A scene picture on its way, or the reason there is none. */
export interface SceneDrawing {
  messageId: number;
  state: Exclude<DrawState, "done">;
  ahead: number;
  error: string;
  /** The words it was to be drawn from, once they are known. */
  words: string;
}

export interface ScenePictures {
  on: boolean;
  kept: ScenePicture[];
  drawing: SceneDrawing[];
}

export const WORDS_MAX = 3000;
export const WORKFLOW_MAX = 400_000;

export interface Size {
  width: number;
  height: number;
}

/** Both are about one megapixel, with sides that divide by 32: what both models are made for. */
export const PORTRAIT_SIZE: Size = { width: 832, height: 1216 };
export const SCENE_SIZE: Size = { width: 1216, height: 832 };

// ---- the ways it starts with ---------------------------------------------------

export const START_WAYS: readonly Way[] = [
  {
    id: "anima",
    name: "Anima",
    kind: "anima",
    model: "anima-base-v1.0.safetensors",
    clip: "qwen_3_06b_base.safetensors",
    vae: "qwen_image_vae.safetensors",
    workflow: "",
    before: "masterpiece, best quality, score_7, anime.",
    avoid: "worst quality, low quality, score_1, score_2, score_3, artist name, blurry, jpeg artifacts",
  },
  {
    id: "moss",
    name: "Moss Image",
    kind: "moss",
    model: "moss_image_sft_int8_convrot.safetensors",
    clip: "qwen3.5_9b_w4a8_gptq.safetensors",
    vae: "flux2-vae_small.safetensors",
    workflow: "",
    before: "Anime-style digital illustration.",
    avoid: "worst quality, bad anatomy, watermark, jpeg artifact",
  },
];

/** Anima for portraits, for its quality. Moss Image for scenes, for its speed. */
export const START_JOB: PictureJob = { portrait: "anima", scene: "moss", every: 0 };

/** How a file for each part of a built-in way is told among all the files ComfyUI has, the best match first. */
const TELLS: Record<Exclude<WayKind, "own">, { model: RegExp[]; clip: RegExp[]; vae: RegExp[] }> = {
  anima: { model: [/anima[-_]?base/i, /anima/i], clip: [/qwen_?3_?0\.?6b_base/i, /qwen_?3_?0\.?6b/i], vae: [/qwen_image_vae/i] },
  moss: { model: [/moss_image_sft.*int8/i, /moss_image_sft/i, /moss_image/i], clip: [/qwen3\.5_9b_w4a8/i, /qwen3\.5_9b/i], vae: [/flux2-vae_small/i, /flux2-vae/i] },
};

/** The way with any file ComfyUI does not have changed to the likeliest one it does have. A file it has is never changed. */
export function withFilesFound(way: Way, files: ComfyFiles): Way {
  if (way.kind === "own") return way;
  const tells = TELLS[way.kind];
  const pick = (now: string, have: string[], ways: RegExp[]): string => {
    if (have.includes(now)) return now;
    for (const tell of ways) {
      const found = have.find((name) => tell.test(name));
      if (found) return found;
    }
    return now;
  };
  return { ...way, model: pick(way.model, files.models, tells.model), clip: pick(way.clip, files.clips, tells.clip), vae: pick(way.vae, files.vaes, tells.vae) };
}

// ---- workflows ------------------------------------------------------------------

export interface GraphNode {
  class_type: string;
  inputs: Record<string, unknown>;
}
export type Graph = Record<string, GraphNode>;

const node = (class_type: string, inputs: Record<string, unknown>): GraphNode => ({ class_type, inputs });

/** The steps both models need, which differ only in a few settings. */
function plainGraph(o: { clipType: string; latent: string; steps: number; cfg: number }): Graph {
  return {
    "1": node("UNETLoader", { unet_name: "%model%", weight_dtype: "default" }),
    "2": node("CLIPLoader", { clip_name: "%clip%", type: o.clipType, device: "default" }),
    "3": node("VAELoader", { vae_name: "%vae%" }),
    "4": node("CLIPTextEncode", { text: "%prompt%", clip: ["2", 0] }),
    "5": node("CLIPTextEncode", { text: "%negative_prompt%", clip: ["2", 0] }),
    "6": node(o.latent, { width: "%width%", height: "%height%", batch_size: 1 }),
    "7": node("KSampler", {
      model: ["1", 0],
      positive: ["4", 0],
      negative: ["5", 0],
      latent_image: ["6", 0],
      seed: "%seed%",
      steps: o.steps,
      cfg: o.cfg,
      sampler_name: "er_sde",
      scheduler: "simple",
      denoise: 1,
    }),
    "8": node("VAEDecode", { samples: ["7", 0], vae: ["3", 0] }),
    "9": node("SaveImage", { images: ["8", 0], filename_prefix: "cerberus/picture" }),
  };
}

const BUILT_IN: Record<Exclude<WayKind, "own">, Graph> = {
  anima: plainGraph({ clipType: "stable_diffusion", latent: "EmptyLatentImage", steps: 32, cfg: 4.5 }),
  moss: plainGraph({ clipType: "moss_image", latent: "EmptyFlux2LatentImage", steps: 25, cfg: 2.5 }),
};

/** Something about a workflow that has to be put right by whoever set it up. The message is shown as it is. */
export class WorkflowProblem extends Error {}

/** Reads a workflow of one's own. Throws a WorkflowProblem in plain words when it is not one ComfyUI could run. */
export function readWorkflow(text: string): Graph {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new WorkflowProblem("That is not a workflow file. In ComfyUI, open the workflow and use Export (API), then bring that file here.");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new WorkflowProblem("That is not a ComfyUI workflow.");
  if (Array.isArray((raw as { nodes?: unknown }).nodes)) {
    throw new WorkflowProblem("That is the kind of file ComfyUI keeps for its own screen. In ComfyUI, open the workflow and use Export (API), then bring that file here.");
  }
  const steps = Object.entries(raw as Record<string, unknown>);
  const isStep = (v: unknown): v is GraphNode =>
    !!v && typeof v === "object" && typeof (v as GraphNode).class_type === "string" && !!(v as GraphNode).inputs && typeof (v as GraphNode).inputs === "object";
  if (steps.length === 0 || !steps.every(([, v]) => isStep(v))) throw new WorkflowProblem("That is not a ComfyUI workflow. In ComfyUI, use Export (API) and bring that file here.");
  const graph = raw as Graph;
  if (!saysWord(graph, "prompt")) {
    throw new WorkflowProblem("The workflow has no %prompt% in it, so it would draw the same thing whatever was asked. Put %prompt% where the description goes, and %negative_prompt% where the words to avoid go.");
  }
  return graph;
}

/** Whether a workflow asks for one of the words Cerberus fills in, such as %model%. */
export function saysWord(graph: Graph, word: string): boolean {
  const all = JSON.stringify(graph);
  return all.includes(`%${word}%`);
}

export interface Asked extends Size {
  words: string;
  /** Where the drawing starts from. The same number and words give the same picture. */
  seed: number;
}

/** The workflow of a way, ready to be handed to ComfyUI. */
export function graphFor(way: Way, asked: Asked): Graph {
  const graph = way.kind === "own" ? readWorkflow(way.workflow) : structuredClone(BUILT_IN[way.kind]);
  const values: Record<string, string | number> = {
    prompt: [way.before.trim(), asked.words.trim()].filter(Boolean).join(" "),
    negative_prompt: way.avoid.trim(),
    width: asked.width,
    height: asked.height,
    seed: asked.seed,
    // What other programs fill in for a workflow, so that one made for them works here as it is.
    steps: 30,
    scale: 4.5,
    sampler: "er_sde",
    scheduler: "simple",
    denoise: 1,
    model: way.model.trim(),
    clip: way.clip.trim(),
    vae: way.vae.trim(),
  };
  const seeded = saysWord(graph, "seed");
  const fill = (value: unknown): unknown => {
    if (typeof value === "string") {
      // Alone, a word takes the kind of its value: a width has to arrive as a number.
      const alone = /^%([a-z_]+)%$/.exec(value)?.[1];
      if (alone) {
        const v = Object.hasOwn(values, alone) ? values[alone] : undefined;
        if (v === undefined) throw new WorkflowProblem(`The workflow asks for %${alone}%, which Cerberus has nothing to fill in for. Put the value itself there.`);
        if (v === "" && alone !== "negative_prompt") throw new WorkflowProblem(`The workflow asks for %${alone}%, and no file is chosen for it.`);
        return v;
      }
      // One pass, so that a word standing in the description itself is left as it was written.
      return value.replace(/%([a-z_]+)%/g, (whole, word: string) => (Object.hasOwn(values, word) ? String(values[word]) : whole));
    }
    if (Array.isArray(value)) return value.map(fill);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v)]));
    return value;
  };
  for (const step of Object.values(graph)) {
    step.inputs = fill(step.inputs) as Record<string, unknown>;
    if (seeded) continue;
    // A workflow with its seed written in would draw one and the same picture for the same words.
    for (const key of ["seed", "noise_seed"]) if (typeof step.inputs[key] === "number") step.inputs[key] = asked.seed;
  }
  return graph;
}

// ---- reading what is sent ---------------------------------------------------------

/** What a portrait's box of words starts as. */
export function portraitWords(look: string): string {
  return ["A portrait of one person, head and shoulders, facing the viewer, plain background.", look.trim().replace(/\s+/g, " ")].filter(Boolean).join(" ").slice(0, WORDS_MAX);
}
