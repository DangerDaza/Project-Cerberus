// What is in a pack of gear, and what using one thing out of it does to somebody's belongings (docs/rulebook.md R238).
//
// A class's starting equipment gives a pack as one thing, and what is in it is theirs all the same: the Caltrops of a
// Dungeoneer's Pack, the seven flasks of Oil of a Burglar's. It stands in their belongings as the one thing it is until
// something in it is used, and from then on what is left of it is listed by itself.

import { readGoods, thingKey, thingWords, type Thing } from "./rulebook-goods.ts";

/** equipment/adventuring-gear: "contains the following items", in the book's own words. */
export const PACKS: Readonly<Record<string, string>> = {
  "Burglar's Pack": "Backpack, Ball Bearings, Bell, 10 Candles, Crowbar, Hooded Lantern, 7 flasks of Oil, 5 days of Rations, Rope, Tinderbox, and Waterskin",
  "Diplomat's Pack": "Chest, Fine Clothes, Ink, 5 Ink Pens, Lamp, 2 Map or Scroll Cases, 4 flasks of Oil, 5 sheets of Paper, 5 sheets of Parchment, Perfume, and Tinderbox",
  "Dungeoneer's Pack": "Backpack, Caltrops, Crowbar, 2 flasks of Oil, 10 days of Rations, Rope, Tinderbox, 10 Torches, and Waterskin",
  "Entertainer's Pack": "Backpack, Bedroll, Bell, Bullseye Lantern, 3 Costumes, Mirror, 8 flasks of Oil, 9 days of Rations, Tinderbox, and Waterskin",
  "Explorer's Pack": "Backpack, Bedroll, 2 flasks of Oil, 10 days of Rations, Rope, Tinderbox, 10 Torches, and Waterskin",
  "Priest's Pack": "Backpack, Blanket, Holy Water, Lamp, 7 days of Rations, Robe, and Tinderbox",
  "Scholar's Pack": "Backpack, Book, Ink, Ink Pen, Lamp, 10 flasks of Oil, 10 sheets of Parchment, and Tinderbox",
};

const INSIDE: ReadonlyMap<string, { name: string; things: readonly Thing[] }> = new Map(Object.entries(PACKS).map(([name, list]) => [thingKey(name), { name, things: readGoods(list).things }]));

/** What one pack of that name holds, or nothing where it is none the book has. */
export const inPack = (name: string): readonly Thing[] => INSIDE.get(thingKey(name))?.things ?? [];

/** Everything somebody has with them, with what is in their packs beside what is loose. */
export function withPacks(things: readonly Thing[]): Thing[] {
  const out = things.map((t) => ({ ...t }));
  for (const p of things) {
    if (p.count <= 0) continue;
    for (const t of inPack(p.name)) {
      const had = out.find((x) => thingKey(x.name) === thingKey(t.name));
      if (had) had.count += t.count * p.count;
      else out.push({ name: t.name, count: t.count * p.count });
    }
  }
  return out;
}

/**
 * What one of a thing used up changes in their belongings: a loose one goes first. With none loose a pack that holds one
 * is opened, and `opens` says which: the pack is gone from the list, and the rest of what was in it is there by itself.
 */
export function takesOne(things: readonly Thing[], name: string): { things: Thing[]; opens?: string } {
  const loose = things.find((t) => t.count > 0 && thingKey(t.name) === thingKey(name));
  const pack = loose ? undefined : things.find((p) => p.count > 0 && inPack(p.name).some((t) => thingKey(t.name) === thingKey(name)));
  if (!pack) return { things: [{ name, count: -1 }] };
  const rest = inPack(pack.name).map((t) => (thingKey(t.name) === thingKey(name) ? { ...t, count: t.count - 1 } : { ...t })).filter((t) => t.count > 0);
  return { things: [{ name: pack.name, count: -1 }, ...rest], opens: pack.name };
}

/** What of the things somebody can use lies in a pack of theirs, for the narrator, who reads what they carry: "in the Dungeoneer's Pack: Caltrops, 2 Oil". */
export const packsHold = (things: readonly Thing[], ofUse: (name: string) => boolean): string[] =>
  things.flatMap((p) => {
    const held = p.count > 0 ? inPack(p.name).filter((t) => ofUse(t.name)) : [];
    return held.length > 0 ? [`in the ${p.name}: ${held.map(thingWords).join(", ")}`] : [];
  });

/** Under the line of such a use. */
export const opensSays = (who: string, pack: string): string => `It came out of ${who}'s ${pack.replace(/\u2019/g, "'")}, and the rest of what was in that is listed by itself from now on.`;
