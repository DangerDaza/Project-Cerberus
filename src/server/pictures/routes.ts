// The addresses the screen uses for pictures.
//
//   - Where ComfyUI is, and what is in each way to draw, are read and changed
//     at the PC only. Another device can ask for a picture and pick a way by
//     its name; it is never told an address and never sends one.
//   - A scene's picture sits under its story's address, where a sealed story
//     does not exist.

import type { Context, Handler, Hono } from "hono";
import { EVERY_CHOICES, graphFor, readWorkflow, SCENE_SIZE, WAY_KINDS, withFilesFound, WORDS_MAX, WORKFLOW_MAX, WorkflowProblem, type ComfyFiles, type WayCheck, type WayInput, type WayKind } from "../../shared/pictures.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { pictureKind } from "../picture.ts";
import type { Play } from "../play.ts";
import { comfyAddress } from "./comfy.ts";
import { buildPortraitPrompt } from "./describe.ts";
import { describe } from "./describing.ts";
import { addWay, changeWay, getAddress, getJob, listWays, pictureBytes, picturesView, removeWay, setAddress, setJob, setWays } from "./store.ts";

export interface PictureRouteDeps {
  app: AppDb;
  play: Play;
  outside: boolean;
  atPc: (handler: Handler) => Handler;
  world: (c: Context) => WorldDb;
  id: (c: Context, name: string) => number;
}

type Body = Record<string, unknown>;

async function read(c: Context): Promise<Body> {
  const b: unknown = await c.req.json().catch(() => null);
  if (b && typeof b === "object" && !Array.isArray(b)) return b as Body;
  throw new UserError("The request was not understood.");
}

function text(b: Body, key: string, max: number): string {
  const v = b[key];
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") throw new UserError(`"${key}" should be text.`);
  if (v.length > max) throw new UserError(`"${key}" is too long.`);
  return v;
}

/** Runs what may find fault with a workflow, and hands the fault on as words to be read. */
function checked<T>(work: () => T): T {
  try {
    return work();
  } catch (err) {
    if (err instanceof WorkflowProblem) throw new UserError(err.message);
    throw err;
  }
}

function wayInput(b: Body): WayInput {
  const kind = text(b, "kind", 20);
  if (!(WAY_KINDS as readonly string[]).includes(kind)) throw new UserError("Choose what this way draws with.");
  const file = (key: string): string => text(b, key, 300).trim();
  const input: WayInput = {
    name: text(b, "name", 80).trim(),
    kind: kind as WayKind,
    model: file("model"),
    clip: file("clip"),
    vae: file("vae"),
    workflow: kind === "own" ? text(b, "workflow", WORKFLOW_MAX) : "",
    before: text(b, "before", 1000).trim(),
    avoid: text(b, "avoid", 1000).trim(),
  };
  if (!input.name) throw new UserError("Give this way to draw a name.");
  // Fills it in once, so that whatever it lacks is said now and not over the first picture.
  checked(() => (input.kind === "own" && readWorkflow(input.workflow), graphFor({ ...input, id: "" }, { words: "a lamp", ...SCENE_SIZE, seed: 1 })));
  return input;
}

const send = (c: Context, bytes: Uint8Array | undefined): Response => {
  const kind = bytes ? pictureKind(bytes) : null;
  if (!bytes || !kind) throw new UserError("That picture doesn't exist.", 404);
  return c.body(bytes as Uint8Array<ArrayBuffer>, 200, { "content-type": kind, "content-length": String(bytes.length) });
};

export function pictureRoutes(hono: Hono, d: PictureRouteDeps): void {
  const { app, play, outside, atPc, world, id } = d;
  const studio = play.studio;
  const view = (c: Context): Response => c.json(picturesView(app, outside));

  hono.get("/api/pictures", view);

  hono.put("/api/pictures", async (c) => {
    const b = await read(c);
    const job = getJob(app);
    const ways = listWays(app);
    for (const key of ["portrait", "scene"] as const) {
      if (b[key] === undefined) continue;
      const wanted = text(b, key, 40);
      if (!ways.some((w) => w.id === wanted)) throw new UserError("That way to draw doesn't exist.", 404);
      job[key] = wanted;
    }
    if (b.every !== undefined) {
      if (!(EVERY_CHOICES as readonly unknown[]).includes(b.every)) throw new UserError("Choose one of the numbers in the list.");
      job.every = b.every as number;
    }
    setJob(app, job);
    studio.tryAgain();
    return view(c);
  });

  hono.put(
    "/api/pictures/address",
    atPc(async (c) => {
      const address = comfyAddress(text(await read(c), "address", 500));
      setAddress(app, address);
      studio.tryAgain();
      if (address) {
        // The files Cerberus looks for go by several names. Whichever this ComfyUI has are put in, if it is there to be asked.
        const files = await studio.comfy(address).files().catch(() => null);
        if (files) setWays(app, listWays(app).map((w) => withFilesFound(w, files)));
      }
      return view(c);
    }),
  );

  hono.post(
    "/api/pictures/test",
    atPc(async (c) => {
      const address = comfyAddress(text(await read(c), "address", 500));
      if (!address) throw new UserError("Type the address first. ComfyUI on this PC is usually http://127.0.0.1:8188.");
      return c.json(await studio.comfy(address).test());
    }),
  );

  /** The files ComfyUI has. Empty lists when it is not there: a name can still be typed. */
  hono.get(
    "/api/pictures/files",
    atPc(async (c) => {
      const none: ComfyFiles = { models: [], clips: [], vaes: [] };
      return c.json(getAddress(app) ? await studio.comfy().files().catch(() => none) : none);
    }),
  );

  hono.post(
    "/api/pictures/ways/check",
    atPc(async (c) => {
      const input = wayInput(await read(c));
      const graph = checked(() => graphFor({ ...input, id: "" }, { words: "a lamp", ...SCENE_SIZE, seed: 1 }));
      const check: WayCheck = { missing: await studio.comfy().missing(graph) };
      return c.json(check);
    }),
  );
  hono.post(
    "/api/pictures/ways",
    atPc(async (c) => {
      addWay(app, wayInput(await read(c)));
      return view(c);
    }),
  );
  hono.put(
    "/api/pictures/ways/:way",
    atPc(async (c) => {
      changeWay(app, c.req.param("way") ?? "", wayInput(await read(c)));
      studio.tryAgain();
      return view(c);
    }),
  );
  hono.delete(
    "/api/pictures/ways/:way",
    atPc((c) => {
      removeWay(app, c.req.param("way") ?? "");
      return view(c);
    }),
  );

  // Portraits. Nothing is saved here: the screen shows the picture, and keeps it with the person if it is wanted.

  hono.post("/api/pictures/portrait-words", async (c) => {
    const b = await read(c);
    const words = await describe(app, buildPortraitPrompt({ summary: text(b, "summary", 2000), look: text(b, "look", 8000) }), c.req.raw.signal);
    return c.json({ words });
  });
  hono.post("/api/pictures/portraits", async (c) => {
    const b = await read(c);
    const words = text(b, "words", WORDS_MAX).trim();
    if (!words) throw new UserError("Say what to draw first.");
    return c.json(studio.startPortrait(words, text(b, "way", 40)));
  });
  hono.get("/api/pictures/portraits/:job", (c) => c.json(studio.portrait(c.req.param("job"))));
  hono.get("/api/pictures/portraits/:job/picture", (c) => send(c, studio.portraitPicture(c.req.param("job")).bytes));
  hono.delete("/api/pictures/portraits/:job", (c) => {
    studio.dropPortrait(c.req.param("job"));
    return c.json({ ok: true });
  });

  // Scenes, each under the reply it was drawn from. Every change answers with the story as it now stands.

  const base = "/api/worlds/:world/stories/:story";
  const story = (c: Context): Response => c.json(play.getState(world(c), id(c, "story")));

  hono.get(`${base}/pictures/:id`, (c) => send(c, pictureBytes(world(c), id(c, "story"), id(c, "id"))));
  hono.post(`${base}/messages/:message/picture`, async (c) => {
    const b = await read(c);
    studio.drawScene(world(c), id(c, "story"), id(c, "message"), { words: text(b, "words", WORDS_MAX), way: text(b, "way", 40) });
    return story(c);
  });
  hono.post(`${base}/messages/:message/picture/stop`, (c) => {
    studio.stopScene(world(c), id(c, "story"), id(c, "message"));
    return story(c);
  });
  hono.post(`${base}/messages/:message/picture/swap`, (c) => {
    studio.swapScene(world(c), id(c, "story"), id(c, "message"));
    return story(c);
  });
  hono.delete(`${base}/messages/:message/picture`, (c) => {
    studio.removeScene(world(c), id(c, "story"), id(c, "message"));
    return story(c);
  });
}
