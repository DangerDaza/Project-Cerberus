// A person as a file, out of one world and into another.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { hasExtras, personFileName, pngWithCard } from "../../src/shared/personfile.ts";
import { readCardFile } from "../../src/shared/stcard.ts";
import { makeTestApp, personId, type TestApp } from "../helpers/app.ts";

const PICTURE = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAKCAIAAAAGpYjXAAAAFElEQVR4nGOcVhHFgA0wYRUdRhIAZ8kBfLWLoYkAAAAASUVORK5CYII="), (c) => c.charCodeAt(0));

let t: TestApp;
let api: ReturnType<typeof createApp>;
beforeEach(() => {
  t = makeTestApp();
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(() => t.cleanup());

async function call<T>(method: string, path: string, data?: unknown, status = 200): Promise<T> {
  const res = await api.request(path, { method, ...(data === undefined ? {} : { body: JSON.stringify(data), headers: { "content-type": "application/json" } }) });
  const text = await res.text();
  expect(res.status, text).toBe(status);
  return JSON.parse(text) as T;
}

const at = (): string => `/api/worlds/${t.world.id}`;
type Made = { card: Record<string, unknown>; picture: boolean };

const TAG = { name: "Lonely", rank: "always", must: "", cant: "", endsWhen: "", changes: "Keeps a talk going", cause: "", target: "", how: "", strength: 3, seen: "open" };
const COVER = { matter: "the long trip", truth: "He sold the boat.", because: "He needed money.", story: "He was fishing.", admits: "Nothing", does: "Burns the papers.", orElse: "Leaves town.", clues: [{ what: "A bill of sale", where: "the desk", innocent: "", proof: true, holds: "His name on it" }] };
const PHASE = (name: string, movesOnWhen: string) => ({ name, wants: "peace", does: "waits", ifAsked: "nothing", movesOnWhen });

describe("a person as a file", () => {
  it("carries everything of theirs to another person, and nothing of the player's or of a story", async () => {
    const walter = personId(t.world, "Walter Brask");
    t.world.updatePerson(walter, { ...t.world.getPerson(walter)!, privateNotes: "MY OWN NOTE", notes: "Über the bridge" });
    await call("PUT", `${at()}/people/${walter}/manners`, { stranger: "Short.", familiar: "Dry.", close: "Warm." });
    await call("PUT", `${at()}/people/${walter}/covers`, { covers: [COVER], skill: "good" });
    await call("PUT", `${at()}/people/${walter}/phases`, { phases: [PHASE("One", "the thaw"), PHASE("Two", "")] });
    await call("POST", `${at()}/people/${walter}/conditions`, TAG);
    await call("POST", `${at()}/people/${walter}/conditions`, { ...TAG, name: "Drunk", rank: "body", must: "Sway", endsWhen: "Sleep" });
    const made = await call<Made>("GET", `${at()}/people/${walter}/card`);
    const whole = JSON.stringify(made.card);
    expect(whole).not.toContain("MY OWN NOTE");
    expect(whole).not.toContain("Drunk");

    // The same inside a picture, which is still a picture.
    const read = readCardFile(pngWithCard(PICTURE, made.card));
    if (!read.ok) throw new Error(read.why);
    expect(read.picture).toBe(true);
    expect(read.card.person).toMatchObject({ name: "Walter Brask", notes: "Über the bridge", privateNotes: "" });
    expect(hasExtras(read.card.own)).toBe(true);
    expect(read.card.said.join(" ")).toContain("1 tag");

    const { person } = await call<{ person: { id: number } }>("POST", `${at()}/people`, read.card.person);
    expect(await call("POST", `${at()}/people/${person.id}/card`, read.card.own)).toEqual({ missed: [] });
    const again = await call<Made>("GET", `${at()}/people/${person.id}/card`);
    // A person whose colour the app picks may be given another one: everything else is the same to the letter.
    expect(again.card).toEqual(made.card);
  });

  it("says what could not be kept, and keeps the rest", async () => {
    const id = personId(t.world, "Walter Brask");
    const { missed } = await call<{ missed: string[] }>("POST", `${at()}/people/${id}/card`, { phases: [PHASE("Alone", "")], tags: [TAG, null, 4], manners: { close: "Warm.", odd: 4 } });
    expect(missed.join(" ")).toContain("Their phases");
    const { card } = await call<Made>("GET", `${at()}/people/${id}/card`);
    expect(JSON.stringify(card)).toContain("Warm.");
    expect(JSON.stringify(card)).toContain("Lonely");
  });

  it("is a card other programs can read, and a damaged part of ours is left alone", () => {
    expect(readCardFile(new TextEncoder().encode(JSON.stringify({ spec: "chara_card_v2", data: { name: "Ada", description: "A smith.", extensions: { cerberus: { person: 4 } } } })))).toMatchObject({ ok: true, card: { person: { name: "Ada", notes: "A smith." } } });
    expect(personFileName('A/B: "C"?', true)).toBe("A B C .png".replace(" .", "."));
    expect(personFileName("...", false)).toBe("Someone.json");
  });
});
