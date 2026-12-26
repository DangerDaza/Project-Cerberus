// How long Cerberus itself takes over a reply, with an AI that answers at once.
// Run from the code's own folder: node tests/speed/replies.mjs
// It uses only what every version has, so an older one can be timed with it too.

import { pathToFileURL } from "node:url";
import { join } from "node:path";

const { makeTestApp, startStory } = await import(pathToFileURL(join(process.cwd(), "tests/helpers/app.ts")).href);
const middle = (l) => l.sort((a, b) => a - b)[Math.floor(l.length / 2)].toFixed(0);

const t = makeTestApp();
t.connect({});
const opened = [];
for (let i = 0; i < 5; i++) {
  const from = performance.now();
  t.worlds.create({ name: `World ${i}`, premise: "", style: "", tone: "", rules: "", narratorNotes: "" });
  opened.push(performance.now() - from);
}
const story = await startStory(t);
const sent = [];
const whole = [];
for (let i = 0; i < 30; i++) {
  const from = performance.now();
  t.play.send(t.world, story, { text: `Sam looks at the clock for the ${i}th time.`, note: "" });
  sent.push(performance.now() - from);
  await t.play.settled(t.world, story);
  whole.push(performance.now() - from);
}
console.log(`A new world: ${middle(opened)} ms. Until the AI is asked: ${middle(sent)} ms. A whole reply with its notes: ${middle(whole)} ms.`);
// One small save, and one small question.
const saves = [];
const asks = [];
for (let i = 0; i < 60; i++) {
  let from = performance.now();
  t.world.setMeta("speed", String(i));
  saves.push(performance.now() - from);
  from = performance.now();
  t.world.getMeta(`speed${i}`);
  asks.push(performance.now() - from);
}
console.log(`One small save: ${saves.sort((a, b) => a - b)[30].toFixed(2)} ms. One small question: ${asks.sort((a, b) => a - b)[30].toFixed(2)} ms.`);
t.cleanup();
