// What somebody carries that a button uses, and how everyone stands to them for it, as the story has it now
// (src/shared/rulebook-carried.ts, docs/rulebook.md R220).

import { firesOf } from "../../shared/rulebook-wield.ts";
import { attacksOf } from "../../shared/rulebook-attack.ts";
import { weaponOf } from "../../shared/rulebook-mastery.ts";
import { bondOn } from "../../shared/rulebook-bonds.ts";
import { conditionsFor } from "../../shared/rulebook-attack.ts";
import { bookCondition, incapacitated } from "../../shared/rulebook-play.ts";
import { binding, spillable, usable, type CarriedAt, type Carrying } from "../../shared/rulebook-carried.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { hasLamp } from "../../shared/rulebook-lamps.ts";
import { mapAim } from "./attack.ts";
import { withPacks } from "../../shared/rulebook-packs.ts";
import { kitsUsed } from "./goods.ts";
import { sizedSheet } from "./grapple.ts";
import { cannotSee } from "./sight.ts";
import { flameBy, lampsNow } from "./lamps.ts";
import { fallenNow } from "./drops.ts";
import { laysNow, oilsNow } from "./spills.ts";
import type { Pack } from "../../shared/rulebook-wield.ts";
import { sheetIn } from "./shape.ts";
import { countedConditions } from "./light.ts";
import { lastingNow } from "./stance.ts";
import { standingNow } from "./full.ts";

/** Somebody in the scene, and how they stand. */
interface Here {
  id: number;
  name: string;
  state: string;
}

/**
 * Nothing where they carry nothing of the kind and nobody lies dying: then neither the map nor who sees whom is asked.
 * `fighters`: who is in the fight that is on, and nobody where none is: what is thrown in a fight is thrown at one of them,
 * since of anybody else the app does not know where they stand. `foes`: those on the other side.
 */
export function carriesNow(world: WorldDb, storyId: number, person: { id: number; name: string }, pack: Pack, scene: readonly Here[], fighters: readonly number[] | undefined, foes: readonly number[]): Carrying | undefined {
  // What is in a pack of gear is theirs to use as what is loose is (docs/rulebook.md R238).
  const things = withPacks(pack.things);
  const any = usable(things);
  const lies = (h: Here): "dying" | "out" | undefined => (h.state === "dying" || h.state === "out" ? h.state : undefined);
  const lamps = lampsNow(world, storyId, person, scene.map((h) => h.id), hasLamp(things));
  // Who is tied up, and with what (docs/rulebook.md R270).
  const tied = new Map<number, string[]>();
  for (const g of lastingNow(world, storyId)) if (bondOn(g) && g.breaks !== undefined && scene.some((h) => h.id === g.personId)) tied.set(g.personId, [...(tied.get(g.personId) ?? []), g.source]);
  const binds = binding(things);
  const held = (id: number): boolean => {
    const on = conditionsFor(countedConditions(world, storyId, id).map((k) => k.name), standingNow(world, storyId, id));
    return incapacitated(on) || on.some((n) => ["grappled", "restrained"].includes(bookCondition(n)?.key ?? ""));
  };
  // Oil that somebody poured out, and nobody has lit (docs/rulebook.md R271).
  const near = oilsNow(world, storyId, person);
  const oils = near && { near, flame: flameBy(world, storyId, person, scene.map((h) => h.id)) };
  // What they let go of in this fight (docs/rulebook.md R280).
  const fell = fallenNow(world, storyId, person.id);
  const fallen = fell.length > 0 ? { fallen: fell } : {};
  if (!any && !oils && tied.size === 0 && !scene.some((h) => h.id !== person.id && lies(h))) return lamps || fell.length > 0 ? { things, kits: {}, at: [], blades: [], ...(lamps ? { lamps } : {}), ...fallen } : undefined;
  const at = scene
    .filter((h) => h.id !== person.id && h.state !== "dead")
    .map((h): CarriedAt => {
      const hand = mapAim(world, storyId, person.id, h, { span: "" }, "melee")?.problem;
      const out = fighters && !fighters.includes(h.id) ? `${h.name} is not in the fight.` : undefined;
      const net = out ?? (any ? mapAim(world, storyId, person.id, h, { span: "range 15 ft." }, "ranged")?.problem : undefined);
      const flask = out ?? (any ? mapAim(world, storyId, person.id, h, { span: "range 20 ft." }, "ranged")?.problem : undefined);
      const unseen = any ? cannotSee(world, storyId, person, h) : undefined;
      return {
        personId: h.id,
        ...(hand ? { hand } : {}),
        ...(net ? { net } : {}),
        ...(flask ? { flask } : {}),
        ...(unseen ? { unseen } : {}),
        size: sizedSheet(world, storyId, h.id).size ?? "medium",
        ...(lies(h) ? { lies: lies(h)! } : {}),
        ...(foes.includes(h.id) ? { against: true as const } : {}),
        ...(binds && held(h.id) ? { held: true as const } : {}),
        ...(tied.has(h.id) ? { bound: tied.get(h.id)! } : {}),
      };
    });
  const blades = any
    ? attacksOf(sheetIn(world, storyId, person.id)).flatMap((a) => {
        const weapon = weaponOf(a);
        const kind = a.damage[0]?.kind;
        return weapon && (kind === "Piercing" || kind === "Slashing") ? [{ attack: a.name, weapon: weapon.name, flies: firesOf(a, "ranged") !== undefined }] : [];
      })
    : [];
  return { things, kits: kitsUsed(world, person.id), at, blades, ...fallen, ...(oils ? { oils } : {}), ...(tied.has(person.id) ? { bound: tied.get(person.id)! } : {}), ...(lamps ? { lamps } : {}), ...(spillable(things) ? { lays: laysNow(world, storyId, person) } : {}) };
}
