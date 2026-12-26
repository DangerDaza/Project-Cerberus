// Tries pictures with a real ComfyUI, without the screens and with no AI:
//
//   npm run picture-test -- http://127.0.0.1:8188 [folder for the pictures]
//
// It finds the files Anima and Moss Image need, says what is missing, and
// draws one portrait and one scene with each, from fixed words.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { graphFor, PORTRAIT_SIZE, portraitWords, SCENE_SIZE, START_WAYS, withFilesFound } from "../../shared/pictures.ts";
import { Comfy, comfyAddress } from "../pictures/comfy.ts";

const [typed = "http://127.0.0.1:8188", folder = "picture-test"] = process.argv.slice(2);
const comfy = new Comfy(comfyAddress(typed));

const there = await comfy.test();
if (!there.ok) {
  console.error(there.error);
  process.exit(1);
}
console.log(`ComfyUI ${there.version} answers.`);
mkdirSync(folder, { recursive: true });

const PICTURES = [
  { name: "portrait", size: PORTRAIT_SIZE, words: portraitWords("A lighthouse keeper in his sixties with a short white beard, wind-reddened cheeks and pale green eyes, wearing a navy wool jumper and a yellow raincoat, smiling a little.") },
  {
    name: "scene",
    size: SCENE_SIZE,
    words:
      "Two people sit across a small wooden table in a lamplit kitchen at night. On the left an old man with a short white beard and a navy jumper pours tea from a brass kettle. On the right a young woman of about thirty with cropped black hair and a green raincoat holds a folded letter and looks up at him, worried. Rain runs down the dark window between them. Seen from the end of the table.",
  },
];

let failed = 0;
const files = await comfy.files();
for (const start of START_WAYS) {
  const way = withFilesFound(start, files);
  console.log(`\n${way.name}: ${way.model}, ${way.clip}, ${way.vae}`);
  const missing = await comfy.missing(graphFor(way, { words: "a lamp", ...SCENE_SIZE, seed: 1 }));
  if (missing.length > 0) {
    console.log(`  Missing: ${missing.join(" ")}`);
    failed += 1;
    continue;
  }
  for (const p of PICTURES) {
    const started = Date.now();
    try {
      const drawn = await comfy.draw(graphFor(way, { words: p.words, ...p.size, seed: 20_261_226 }), new AbortController().signal);
      const file = join(folder, `${way.id}-${p.name}.${drawn.mime.slice(6)}`);
      writeFileSync(file, drawn.bytes);
      console.log(`  ${p.name}: ${((Date.now() - started) / 1000).toFixed(1)} seconds, ${Math.round(drawn.bytes.length / 1024)} KB, ${file}`);
    } catch (err) {
      failed += 1;
      console.log(`  ${p.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
process.exit(failed > 0 ? 1 : 0);
