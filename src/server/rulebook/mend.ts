// Mending a roll that just failed: a Bardic Inspiration die added to it, or the
// saving throw made again (src/shared/rulebook-mend.ts). The line is taken back
// and made again from what was asked and the dice it had, as Heroic Inspiration
// does it (inspire.ts): one line in place of another, so Undo and what the
// narrator reads know nothing of the first.

import { failedWords, mendLabel, testFor, type DieHeld, type Mended, type MendOffer } from "../../shared/rulebook-mend.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { cardsBack } from "./cards.ts";
import { withMend } from "./dice.ts";
import { fightDo } from "./fight.ts";
import { REMAKE, lastRoll, playViewInspire } from "./inspire.ts";
import { bookDice } from "./light.ts";
import { heldNow, mendersNow } from "./menders.ts";

/** Who could mend which roll of theirs now. Usually nobody. */
export function mendView(world: WorldDb, storyId: number): MendOffer[] {
  const last = lastRoll(world, storyId);
  const tests = last?.roll.tape.tests ?? [];
  if (!last || tests.length === 0) return [];
  const actor = last.roll.attack?.personId ?? last.roll.cast?.personId ?? last.roll.use?.personId;
  const out: MendOffer[] = [];
  // Whose roll failed, for what mends it, and whose succeeded, for what the other side can take off it.
  const whose = (ok: boolean) => [...new Set(tests.filter((t) => t.ok === ok).map((t) => t.who))].map((who) => ({ who, spoils: ok }));
  for (const { who, spoils } of [...whose(false), ...whose(true)]) {
    // Someone who ended their own turn has let the moment go.
    if (last.passed && who === actor && !spoils) continue;
    const name = world.getPerson(who)?.name ?? "";
    for (const m of mendersNow(world, storyId, who, { passed: last.passed !== null, spoils })) {
      // Seeking Spell is for "an attack roll for a spell": a roll of the line of their own casting.
      if (m.spell && last.roll.cast?.personId !== who) continue;
      if (m.skilled && !((last.roll.check?.proficiency ?? 0) > 0)) continue;
      const at = testFor(tests, who, m);
      if (at >= 0) out.push({ messageId: last.line.id, personId: who, name, how: m.id, ...(m.by === undefined ? {} : { by: m.by }), label: mendLabel(m), words: failedWords(name, tests[at]!) });
    }
  }
  return out;
}

/** What the play screen needs: everything before it, and in a world played the Full way the rolls that could be mended and the Bardic Inspiration dice that are held. */
export function playViewMend(world: WorldDb, storyId: number): RulebookPlay | null {
  const view = playViewInspire(world, storyId);
  if (!view || view.mode !== "full") return view;
  const mend = mendView(world, storyId);
  const bardic: DieHeld[] = heldNow(world, storyId);
  return mend.length > 0 || bardic.length > 0 ? { ...view, ...(mend.length > 0 ? { mend } : {}), ...(bardic.length > 0 ? { bardic } : {}) } : view;
}

/** Mends one roll of the last line. */
export function mendRoll(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): void {
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const last = lastRoll(world, storyId);
  const offer = mendView(world, storyId).find((o) => o.messageId === r.messageId && o.personId === r.personId && o.how === r.how && o.by === (typeof r.by === "number" ? r.by : undefined));
  if (!last || !offer) throw new UserError("That is for a roll of theirs that failed just now.", 409);
  const m = [false, true].flatMap((spoils) => mendersNow(world, storyId, offer.personId, { passed: last.passed !== null, spoils })).find((x) => x.id === offer.how && x.by === offer.by)!;
  const { did, request, dice, tests = [] } = last.roll.tape;
  const test = testFor(tests, offer.personId, m);
  const t = tests[test]!;
  world.db.transaction(() => {
    if (last.passed) world.deleteMessage(last.passed.id);
    // A card the line ended stands again before the line is made again, which ends it anew (cards.ts).
    cardsBack(world, last.line);
    world.deleteMessage(last.line.id);
    const die = m.die ? { sides: m.die, n: Array.from({ length: m.dice ?? 1 }, () => bookDice.die(m.die!)).reduce((a, b) => a + b, 0), ...((m.dice ?? 1) > 1 ? { count: m.dice! } : {}) } : undefined;
    // Made again, the roll's own d20s are thrown anew. Every other die of the line is the one it was. A new roll with
    // Advantage may take more d20s than the first, or fewer: its own are left out here and all thrown as it is made (dice.ts).
    const own = (at: number): boolean => at >= t.at && at < t.at + t.count;
    const changed = dice.filter((_d, at) => !(m.better && own(at))).map((d, at) => (m.anew && !m.better && own(at) ? { ...d, n: bookDice.d20() } : { ...d }));
    const mended: Omit<Mended, "made"> = {
      personId: offer.personId,
      who: offer.name,
      how: m.id,
      name: m.name,
      test,
      kind: t.kind,
      what: t.what,
      plus: ((die?.n ?? 0) + (m.plus ?? 0)) * (m.spoils ? -1 : 1),
      ...(m.spoils ? { spoils: true as const } : {}),
      ...(die ? { die } : {}),
      ...(m.from ? { from: m.from } : {}),
      ...(m.anew ? { anew: true as const } : {}),
      ...(m.spent ? { spent: m.spent } : {}),
      ...(m.by === undefined ? {} : { by: m.by }),
      ...(m.reaction ? { reaction: true as const } : {}),
      ...(m.better ? { better: true as const } : {}),
    };
    withMend(mended, { dice: changed, ...(last.roll.inspired ? { inspired: last.roll.inspired } : {}), ifMade: m.ifMade === true }, () => REMAKE[did](world, storyId, request, opts, last.roll));
    // Should the line come out without that roll in it, nothing is changed at all: the transaction is taken back.
    // (A line written in place of the newest one can be given the number that one had.)
    const landed = world.pendingEvents(storyId).some((e) => e.id >= last.line.id && e.kind === "dice" && parseJson<DiceRoll>(e.data)?.mended !== undefined);
    if (!landed) throw new UserError("That roll could not be made again. Nothing was changed.", 409);
    if (last.passed) fightDo(world, storyId, { do: "next" }, opts);
  });
}
