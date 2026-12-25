// Takes a picture of every theme that ships, from the real app: the story on
// a PC and on a phone, and Settings with the list of themes. It is how the
// themes are looked at side by side when one is added or changed.
//
//   npm run build
//   node scripts/theme-pictures.mjs <folder to put the pictures in> [theme ids...]
//
// It starts a throwaway Cerberus of its own (an empty data folder, the
// stand-in narrator), makes a small world nobody plays, and leaves nothing
// behind but the pictures.
//
// The words in the pictures are written here, so that every theme shows the
// same scene. Which of them are red and which blue is marked on the page for
// the picture, with the app's own marks, because the stand-in narrator cannot
// be told what to write word for word.

import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const [, , outArg, ...only] = process.argv;
if (!outArg) {
  console.error("Say where the pictures go: node scripts/theme-pictures.mjs <folder> [theme ids...]");
  process.exit(1);
}
const out = resolve(outArg);
mkdirSync(out, { recursive: true });

const PORT = Number(process.env.CERBERUS_PICTURE_PORT ?? 42371);
process.env.CERBERUS_DATA = mkdtempSync(join(tmpdir(), "cerberus-pictures-"));
process.env.CERBERUS_PORT = String(PORT);
process.env.CERBERUS_OUTSIDE_PORT = String(PORT + 1);
process.env.CERBERUS_STANDIN_DELAY_MS = "2";
process.env.CERBERUS_HEADS = "off";
// The pictures are of the app in play, not of the first launch.
process.env.CERBERUS_WELCOME = "off";
await import("../dist/server/main.js");
const { THEMES } = await import("../dist/shared/theme-list.js");

const base = `http://localhost:${PORT}`;
const api = async (method, path, data) => {
  const res = await fetch(base + path, {
    method,
    headers: data === undefined ? undefined : { "content-type": data instanceof Uint8Array ? "application/octet-stream" : "application/json" },
    body: data === undefined ? undefined : data instanceof Uint8Array ? data : JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
};

for (let i = 0; i < 50; i++) {
  try {
    await api("GET", "/api/state");
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 200));
  }
}

// ---- a small world, and one scene of it ------------------------------------------------

await api("POST", "/api/connections", { name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "" });
const world = await api("POST", "/api/worlds", { name: "The Lantern Coast", premise: "A fishing town at the end of a long mud flat, where the tide keeps its own accounts.", style: "" });
const person = async (name, role, summary) =>
  (await api("POST", `/api/worlds/${world.id}/people`, { name, role, summary, look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" })).person;
const tomas = await person("Tomas Reed", "player", "Crews the last boat out, when he is on time.");
const marit = await person("Marit Oduya", "cast", "Mends nets on the harbour wall and misses nothing.");
const fenn = await person("Old Fenn", "cast", "Keeps a book of who owes what.");

const browser = await chromium.launch();

/** A drawn stand-in for a portrait: a head and shoulders in a few flat tones. Nobody's face. */
async function portrait(hue, turn) {
  const page = await browser.newPage();
  const data = await page.evaluate(
    ([h, t]) => {
      const c = document.createElement("canvas");
      c.width = 368;
      c.height = 464;
      const x = c.getContext("2d");
      const tone = (l, s = 30) => `hsl(${h} ${s}% ${l}%)`;
      const back = x.createLinearGradient(0, 0, 368, 464);
      back.addColorStop(0, tone(34));
      back.addColorStop(1, tone(14));
      x.fillStyle = back;
      x.fillRect(0, 0, 368, 464);
      // shoulders, neck, head, and hair as one dark cap
      x.fillStyle = tone(9, 24);
      x.beginPath();
      x.ellipse(184 + t * 8, 500, 176, 150, 0, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = tone(52, 26);
      x.fillRect(158 + t * 10, 290, 52, 80);
      x.fillStyle = tone(66, 30);
      x.beginPath();
      x.ellipse(184 + t * 12, 214, 82, 104, t * 0.06, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = tone(7, 30);
      x.beginPath();
      x.ellipse(184 + t * 6, 176, 96, 92, t * 0.12, Math.PI * 0.98, Math.PI * 2.08);
      x.fill();
      return c.toDataURL("image/png").split(",")[1];
    },
    [hue, turn],
  );
  await page.close();
  return new Uint8Array(Buffer.from(data, "base64"));
}

await api("PUT", `/api/worlds/${world.id}/people/${tomas.id}/picture`, await portrait(205, -1));
await api("PUT", `/api/worlds/${world.id}/people/${marit.id}/picture`, await portrait(18, 1));
// Old Fenn has no picture, so that the letter that stands in for one is in the pictures too.

const { storyId } = await api("POST", `/api/worlds/${world.id}/stories`, {
  title: "The seat on the boat",
  playerId: tomas.id,
  scene: { place: "The harbour wall", storyTime: "1911-10-02T05:40", weather: "Low mist" },
  castIds: [marit.id, fenn.id],
  opening: "Tomas comes down to the harbour late.",
});
const story = `/api/worlds/${world.id}/stories/${storyId}`;
const settled = async () => {
  for (;;) {
    const state = await api("GET", story);
    if (!state.live) return state;
    await new Promise((r) => setTimeout(r, 60));
  }
};
await settled();
await api("POST", `${story}/send`, { text: "I ask her who took my place.", note: "" });
const state = await settled();
const told = state.messages.filter((m) => m.role === "narrator");

const FIRST = [
  "The tide is out and the mud flats shine like pewter. Nobody has lit the harbour lamp.",
  "[Marit Oduya] “You’re late. The boat went without you.”",
  "She does not look up from the net in her lap. A gull has left a ring of small bones on the step.",
].join("\n\n");
const SECOND = [
  "Marit’s hands stop moving.",
  "[Marit Oduya] “Fenn did. He said you owed him the seat, and the boat with it.”",
  "[Old Fenn] “A debt’s a debt, lad. It is all written down.”",
  "Out on the flats a bell begins to ring, where no bell has ever hung.",
].join("\n\n");
await api("PUT", `${story}/messages/${told[0].id}`, { text: FIRST });
await api("PUT", `${story}/messages/${told.at(-1).id}`, { text: SECOND });

/** What each head caused, for the picture: the older reply shows the colours paled, the newest shows them full. */
const MARKS = [
  ["evil", "Nobody has lit the harbour lamp."],
  ["chaos", "A gull has left a ring of small bones on the step."],
  ["evil", "He said you owed him the seat, and the boat with it.”"],
  ["chaos", "Out on the flats a bell begins to ring, where no bell has ever hung."],
];

async function mark(page) {
  await page.evaluate((marks) => {
    for (const [head, words] of marks) {
      const walker = document.createTreeWalker(document.querySelector(".story-col"), NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = node.data.indexOf(words);
        if (at < 0) continue;
        const rest = node.splitText(at);
        rest.splitText(words.length);
        const span = document.createElement("span");
        span.className = `by-${head}`;
        span.dataset.head = head;
        rest.replaceWith(span);
        span.append(rest);
        break;
      }
    }
  }, MARKS);
}

// ---- the pictures -----------------------------------------------------------------------

const themes = only.length > 0 ? THEMES.filter((t) => only.includes(t.id)) : THEMES;
const storyUrl = `${base}/#/world/${world.id}/story/${storyId}`;
// No red crosses the screen while a picture is taken.
const calm = { reducedMotion: "reduce" };

async function shoot(context, url, file, ready) {
  const page = await context.newPage();
  await page.goto(url);
  await ready(page);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(out, file) });
  await page.close();
}

const pc = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, ...calm });
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, ...calm });
const storyReady = async (page) => {
  await page.getByRole("button", { name: "Another version" }).waitFor();
  await mark(page);
};
const settingsReady = async (page) => {
  await page.getByRole("heading", { name: "The look" }).scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: /^Show all/ }).click();
  await page.getByRole("heading", { name: "The look" }).evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.mouse.wheel(0, -60);
};

let n = 0;
for (const theme of themes) {
  await api("PUT", "/api/look", { chosen: theme.id });
  const tag = `${String(THEMES.indexOf(theme)).padStart(2, "0")}-${theme.id}`;
  await shoot(pc, storyUrl, `${tag}-story.png`, storyReady);
  await shoot(phone, storyUrl, `${tag}-phone.png`, storyReady);
  await shoot(pc, `${base}/#/world/${world.id}/people`, `${tag}-people.png`, (page) => page.getByRole("button", { name: /Marit Oduya/ }).waitFor());
  await shoot(pc, `${base}/#/settings`, `${tag}-settings.png`, settingsReady);
  console.log(`${++n} of ${themes.length}: ${theme.name}`);
}
await api("PUT", "/api/look", { chosen: "black" });

await browser.close();
console.log(`The pictures are in ${out}`);
process.exit(0);
