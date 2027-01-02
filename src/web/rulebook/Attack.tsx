// Playing by the rule book, the Full way: attacks. The panel on the play
// screen that rolls one, the line an attack leaves in the story, and the list
// of attacks on a person's sheet. The app does the rolling and the sums; this
// only asks for them and shows what a roll will be before it is made.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { aimAt, standOf } from "../../shared/rulebook-board.ts";
import {
  ATTACKS_MOST,
  ATTACK_BONUS_HIGH,
  ATTACK_BONUS_LOW,
  ATTACK_NAME_MOST,
  ATTACK_RIDER_MOST,
  COVERS,
  PLAIN_ATTACK,
  attackFromWeapon,
  attackWords,
  UNARMED,
  attacksOf,
  conditionsFor,
  damageNumbers,
  damageWords,
  howOf,
  planAttack,
  readDice,
  unarmedStrike,
  type Attack,
  type AttackInput,
  type AttackReach,
  type AttackRequest,
  type Cover,
} from "../../shared/rulebook-attack.ts";
import { againWords } from "../../shared/rulebook-inspire.ts";
import { mendWords } from "../../shared/rulebook-mend.ts";
import { chargeWhy, lastingCharge } from "../../shared/rulebook-lasting.ts";
import { madeWith } from "../../shared/rulebook-on-hit.ts";
import { DAMAGE_TYPES, eventNumbers, vitalsOf, type DamageType } from "../../shared/rulebook-full.ts";
import { hindersOf } from "../../shared/rulebook-armor.ts";
import { ABILITY_NAME, bookCondition, plainSheet, signed, type RulebookPlay, type Sheet } from "../../shared/rulebook-play.ts";
import type { Ability, WeaponEntry } from "../../shared/rulebook.ts";
import { classStateOf } from "../../shared/rulebook-classes.ts";
import { giftsLeft, hitDiceOf, startsOn, strikeOf, strikeTicks } from "../../shared/rulebook-strikes.ts";
import { DIVINE_FAVOR, casterScene, honedOn, spelledAttack } from "../../shared/rulebook-spell-weapons.ts";
import { markStrike } from "../../shared/rulebook-held.ts";
import { canStrike } from "../../shared/rulebook-openings.ts";
import { riderSplit } from "../../shared/rulebook-rider.ts";
import { isCrossbow, isRangedWeapon, masteryOf, propertiesOf, riderOpen, weaponOf } from "../../shared/rulebook-mastery.ts";
import { MASTERY_WORDS } from "../../shared/rulebook-picks.ts";
import { isAnswer, ownShot, ownTicks, purseOf } from "../../shared/rulebook-subplay.ts";
import { hitWords } from "../../shared/rulebook-hits.ts";
import { takesWhy, wielding } from "../../shared/rulebook-wield.ts";
import { fellSays, pickedSays } from "../../shared/rulebook-drops.ts";
import { afterWords, didWords, strikeWords } from "../../shared/rulebook-short.ts";
import { heldLine } from "../../shared/rulebook-spells.ts";
import type { FilledAttack, Which } from "../../shared/rulebook-whichblow.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { HeldNote, Told } from "./Told.tsx";
import { api, messageOf } from "../api.ts";
import { Button, Field, Notice } from "../ui.tsx";
import { cx } from "../lib.ts";
import { Choice, Pick, ReadLine, leaning, pressedChoice, useFilled } from "./Filled.tsx";

// ---- the Attack screen, and the same form on a fight's screen ------------------------

/** What an attack is made with. On the screen that opens over the story, `onWhich` fills it in from the story, and it is gone once the attack is rolled. */
export function AttackForm({
  book,
  onAttack,
  onClose,
  over,
  had = () => [],
}: {
  book: RulebookPlay;
  /** In a fight: what somebody has had this turn of what is once a turn, which starts unticked then. */
  had?: (personId: number) => readonly string[];
  onAttack: (input: AttackRequest) => Promise<boolean>;
  onClose: () => void;
  /** Set on the screen over the story, which has a way out of its own. */
  over?: { onWhich: () => Promise<Which<FilledAttack>> };
}) {
  const standing = book.standing ?? [];
  const alive = standing.filter((s) => s.standing.state !== "dead");
  // In a fight the panel opens on whoever's turn it is, aimed at the first of the other side still standing.
  const fight = book.fight ?? null;
  const sideOf = (personId: number | undefined): string | undefined => fight?.fighters.find((f) => f.personId === personId)?.side;
  const strikers = alive.filter((s) => canStrike(book.sheets, s.personId));
  const turn = fight ? strikers.find((s) => s.personId === fight.turn && s.standing.state === "up") : undefined;
  const [attackerId, setAttackerId] = useState((turn ?? strikers[0])?.personId ?? 0);
  const attacker = strikers.find((s) => s.personId === attackerId) ?? strikers[0];
  const others = alive.filter((s) => s.personId !== attacker?.personId);
  const foe = fight
    ? fight.fighters.map((f) => others.find((s) => s.personId === f.personId)).find((s) => s && s.standing.state === "up" && sideOf(s.personId) !== sideOf(attacker?.personId))
    : undefined;
  const [targetId, setTargetId] = useState((foe ?? others[0])?.personId ?? 0);
  const target = others.find((s) => s.personId === targetId) ?? others[0];
  const sheetOf = (personId: number | undefined): Sheet => (personId !== undefined ? book.sheets[personId] : undefined) ?? plainSheet();
  const attacks = attacksOf(sheetOf(attacker?.personId));
  /** The mastery it is used with, and what that does. */
  const aboutBlow = (a: (typeof attacks)[number]): { about?: string } => {
    const mastery = masteryOf(sheetOf(attacker?.personId), a);
    return mastery ? { about: `${mastery}: ${MASTERY_WORDS[mastery] ?? ""}` } : {};
  };
  const [picked, setPicked] = useState("");
  const attack = attacks.find((a) => a.name === picked) ?? attacks[0]!;
  const [asked, setAsked] = useState<"melee" | "ranged">("melee");
  const how = howOf(attack, asked);
  /** Unset, a blow by hand is struck from beside them and a shot is not. */
  const [beside, setBeside] = useState<boolean | null>(null);
  const close = beside ?? how === "melee";
  const [longRange, setLongRange] = useState(false);
  const [crowded, setCrowded] = useState(false);
  const [cover, setCover] = useState<Cover>("none");
  const [edge, setEdge] = useState<"none" | "advantage" | "disadvantage">("none");
  const [fearOutOfSight, setFearOutOfSight] = useState(false);
  const [onGrappler, setOnGrappler] = useState(false);
  const [knockOut, setKnockOut] = useState(false);
  const [working, setWorking] = useState(false);
  /** What in the story makes the moment lean, where the story was what said so. */
  const [because, setBecause] = useState("");
  const { reading, touched } = useFilled(over && !fight && alive.length > 1 ? over.onWhich : undefined, (f: FilledAttack) => {
    setAttackerId(f.personId);
    if (f.targetId) setTargetId(f.targetId);
    if (f.attack) setPicked(f.attack);
    if (f.how) setAsked(f.how);
    setBeside(f.close);
    setCover(f.cover);
    setLongRange(f.longRange);
    setCrowded(f.crowded);
    setKnockOut(f.knockOut);
    setEdge(f.edge);
    setBecause(f.because);
  });
  const ref = useRef<HTMLFormElement>(null);
  const alone = !over;
  // What the attacker's class adds to an attack, each a tick: Rage Damage, Sneak Attack and the like. A tick that
  // starts on stays on until it is taken off, and one that starts off is on only for the attack it was ticked for.
  const [extras, setExtras] = useState<Record<string, boolean>>({});
  /** The damage type picked for a tick that offers some: a Divine Strike's, a Primal Strike's. */
  const [extraKinds, setExtraKinds] = useState<Record<string, string>>({});
  const klass = attacker ? classStateOf(sheetOf(attacker.personId)) : null;
  const switchedOn = (book.uses ?? []).find((u) => u.personId === attacker?.personId)?.on.map((o) => o.id) ?? [];
  const usesOf = (book.uses ?? []).find((u) => u.personId === attacker?.personId);
  const caster = (book.casting ?? []).find((c) => c.personId === attacker?.personId);
  const strikeScene = { fighting: !!book.fight, gifts: giftsLeft(usesOf), attack: attack.name, ...casterScene(caster), ...(attacker ? hitDiceOf(book, attacker.personId) : {}) };
  // What a subclass of the world's own lets go with it, but for what answers a miss, which is not an attack of their turn.
  // What goes with a companion's attack is its holder's, in its holder's turn.
  const keeperId = sheetOf(attacker?.personId).companion?.of ?? attacker?.personId;
  const led = keeperId !== attacker?.personId;
  const keepers = led ? (book.uses ?? []).find((u) => u.personId === keeperId) : usesOf;
  const ofOwn = ownTicks(led ? classStateOf(sheetOf(keeperId)) : klass, purseOf(keepers), { ...(led ? { companion: true } : {}), held: (book.casting ?? []).find((c) => c.personId === keeperId)?.holding ?? "", how, name: attack.name, bare: attack.name === UNARMED, props: propertiesOf(attack), deals: attack.damage[0]?.kind ?? "", ...(book.fight ? { mine: book.fight.turn === attacker?.personId || book.fight.turn === keeperId, opening: book.fight.round === 1 } : {}), used: keepers?.used ?? [] }).filter((t) => !isAnswer(t.when));
  const ticks = [...strikeTicks(klass, switchedOn, how, strikeScene), ...ofOwn];
  /** Whom a swing that carries on is for. */
  const [secondId, setSecondId] = useState(0);
  const ticked = ticks
    .filter((t) => extras[`${attacker?.personId}/${t.id}`] ?? startsOn(t, had(keeperId ?? 0), (id) => extras[`${attacker?.personId}/${id}`] === true))
    .map((t) => (t.kinds ? `${t.id}:${extraKinds[`${attacker?.personId}/${t.id}`] ?? t.kinds[0]}` : t.id));
  // What the book adds to it, and how much of that is left to whoever plays (docs/rulebook.md R218).
  const adds = riderSplit(riderOpen(attack.rider), { fighting: !!book.fight, map: !!book.map });
  const besides = others.filter((s) => s.personId !== target?.personId);
  const swings = ofOwn.some((t) => t.second && ticked.includes(t.id));
  const second = besides.find((s) => s.personId === secondId) ?? besides[0];
  const hurt = !!target && target.standing.hp < target.max;
  const strike = strikeOf(klass, switchedOn, ticked, { how, kind: attack.damage[0]?.kind ?? "", targetHurt: hurt, ...strikeScene });
  // What a spell does to this attack, said before the roll as the app will make it: True Strike and Shillelagh have
  // it made with the spellcasting ability, a mark and Divine Favor add to a hit (src/shared/rulebook-spell-weapons.ts).
  // Magic Weapon lasts by the minute, in a fight and out of one: it is among what the screen is given as lasting.
  const spelled = attacker ? spelledAttack(sheetOf(attacker.personId), attack, how, { trueStrike: strikeScene.trueStrike && ticked.includes("true-strike"), cudgel: strikeScene.shillelagh, honed: honedOn(book.lasting ?? [], attacker.personId, attack), honedBy: (book.lasting ?? []).find((g) => g.what === "honed" && g.personId === attacker.personId && g.word === weaponOf(attack)?.name)?.source }) : null;
  const made = spelled ? { ...attack, bonus: spelled.bonus, damage: spelled.damage } : attack;
  const marked = caster && target ? markStrike([{ by: caster.personId, spell: caster.holding, on: caster.on ?? [], choice: "", slot: 0 }], caster.personId, target.personId, klass) : null;
  const favored = caster?.favored === true && weaponOf(attack) !== undefined;
  // What a spell of the world's own adds to it (docs/rulebook.md R200).
  const charges = attacker ? lastingCharge(book.lasting ?? [], attacker.personId, { how, weapon: weaponOf(attack)?.name, unarmed: madeWith({ name: attack.name, how }) === "unarmed" }) : [];
  const spellDamage = [...(marked ? [marked.damage] : []), ...(favored ? [DIVINE_FAVOR] : []), ...charges.map((c) => ({ count: c.count, sides: c.sides, plus: 0, kind: c.kind as DamageType }))];
  const spellWhy = [...(spelled?.why ?? []), ...(marked ? [marked.why] : []), ...(favored ? ["Divine Favor: 1d4 Radiant damage more."] : []), ...charges.map(chargeWhy)];
  // A Monk's Empowered Strikes change the type of the attack's own damage; everything else only adds to it.
  const ownDamage = strike.kind ? made.damage.map((d) => ({ ...d, kind: strike.kind! })) : made.damage;

  useEffect(() => {
    // The screen over the story sees to both itself.
    if (!alone) return;
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, alone]);

  const own = conditionsFor(attacker ? (book.counted[attacker.personId] ?? []) : [], attacker?.standing);
  const theirs = conditionsFor(target ? (book.counted[target.personId] ?? []) : [], target?.standing);
  const under = (key: string): boolean => own.some((n) => bookCondition(n)?.key === key);
  // On a map the squares say all of this, as the app will measure it when it rolls (src/server/rulebook/attack.ts).
  const [here, there] = [attacker, target].map((x) => (book.map && x ? standOf(book.map, x.personId) : undefined));
  const walk = book.map?.walks.find((w) => w.personId === attacker?.personId);
  const measured = book.map && here && there && target ? aimAt(book.map.ground, { ...here, ...(walk?.walker.dry ? { dry: true as const } : {}), ...(walk?.walker.swims ? { swims: true as const } : {}) }, there, attack, how, walk?.bodies ?? [], { target: target.name }, Math.abs((book.map.heights?.[attacker?.personId ?? 0] ?? 0) - (book.map.heights?.[target.personId] ?? 0))) : null;
  const aimed: AttackInput = {
    ...PLAIN_ATTACK,
    how,
    close,
    longRange: how === "ranged" && longRange,
    crowded: how === "ranged" && crowded,
    closeFree: book.shotsFree === true,
    cover,
    advantage: edge === "advantage",
    disadvantage: edge === "disadvantage",
    fearOutOfSight: under("frightened") && fearOutOfSight,
    onGrappler: under("grappled") && onGrappler,
    knockOut: how === "melee" && knockOut,
    ...(measured ? { close: measured.close, longRange: measured.longRange, cover: measured.cover === "total" ? "none" : measured.cover, crowded: false } : {}),
  };
  // The box ticked goes to the app as it is; the plan shown leaves out what a feat passes by.
  const shot = ownShot(attacker ? classStateOf(sheetOf(attacker.personId)) : null, aimed, { ranged: how === "ranged", weapon: isRangedWeapon(attack), crossbow: isCrossbow(attack) });
  // What the weapon asks of whoever holds it, said before the roll as the app will hold them to it (src/shared/rulebook-wield.ts).
  const carried = (book.goods ?? []).find((g) => g.personId === attacker?.personId);
  const wield = attacker ? wielding(sheetOf(attacker.personId), attack, how, attacker.name, { kept: carried?.kept === true, things: carried?.things ?? [] }) : null;
  const plan = target
    ? planAttack(made, own, theirs, book.acNow?.[target.personId] ?? vitalsOf(sheetOf(target.personId)).ac, shot.input, {
        features: attacker ? sheetOf(attacker.personId).features : undefined,
        targetFeatures: sheetOf(target.personId).features,
        untrained: attacker ? hindersOf(sheetOf(attacker.personId)).untrained : "",
        ...(wield?.heavy ? { heavy: wield.heavy } : {}),
        ...(measured?.drags ? { drags: measured.drags } : {}),
        ...(strike.advantage ? { advantage: strike.advantage } : {}),
        ...(strike.forgo ? { forgo: true } : {}),
      })
    : null;

  function submit(e: FormEvent): void {
    e.preventDefault();
    if (!attacker || !target || !plan || plan.cannot || wield?.cannot || measured?.problem) return;
    setWorking(true);
    void onAttack({ personId: attacker.personId, targetId: target.personId, attack: attack.name, ...aimed, extras: ticked, ...(swings && second ? { secondId: second.personId } : {}) }).then((ok) => {
      if (ok && over) {
        onClose();
        return;
      }
      setWorking(false);
      // Every attack starts with what goes with it by itself, but for what was unticked; what is once a turn and was had is not ticked again.
      setExtras((was) => Object.fromEntries(Object.entries(was).filter(([key, on]) => !on && ticks.some((t) => t.start && key.endsWith(`/${t.id}`)))));
    });
  }

  if (alive.length < 2) {
    return (
      <form ref={ref} className={cx("form attack-form", alone && "popover")} aria-label="Attack" onSubmit={(e) => e.preventDefault()}>
        <p className="muted">An attack needs two people in the scene who are alive. Bring someone in from the cast first.</p>
        {alone && (
          <div className="row">
            <Button onClick={onClose}>Close</Button>
          </div>
        )}
      </form>
    );
  }

  const dice = plan?.mode === "advantage" ? "The higher of two d20" : plan?.mode === "disadvantage" ? "The lower of two d20" : "d20";
  return (
    <form ref={ref} className={cx("form attack-form", alone && "popover")} aria-label="Attack" onSubmit={submit} onChange={touched} onClickCapture={(e) => pressedChoice(e) && touched()}>
      <ReadLine reading={reading} what="attack" press="Roll the attack" />
      <Pick label="Who attacks" options={strikers.map((s) => ({ id: s.personId, name: s.name }))} value={attacker?.personId} onPick={setAttackerId} />
      <Pick label="Whom" options={others.map((s) => ({ id: s.personId, name: s.name }))} value={target?.personId} onPick={setTargetId} />
      <div className="pick-one" role="group" aria-label="With">
        <span className="field-label">With</span>
        <div className="attack-choices">
          {attacks.map((a) => (
            <Choice key={a.name} name={a.name} note={`${signed(a.bonus)}, ${damageWords(a.damage)}`} {...aboutBlow(a)} picked={a.name === attack.name} onPick={() => setPicked(a.name)} />
          ))}
        </div>
      </div>
      {attack.reach === "either" && (
        <Pick
          label="How"
          options={[
            { id: "melee", name: "By hand" },
            { id: "ranged", name: "Thrown or shot" },
          ]}
          value={how}
          onPick={setAsked}
        />
      )}
      {(how === "melee" || under("frightened") || under("grappled")) && (
        <div className="row hp-ticks">
          {how === "melee" && (
            <label className="check">
              <input type="checkbox" checked={knockOut} onChange={(e) => setKnockOut(e.target.checked)} />
              <span>Knock them out rather than bring them to 0</span>
            </label>
          )}
          {under("frightened") && (
            <label className="check">
              <input type="checkbox" checked={fearOutOfSight} onChange={(e) => setFearOutOfSight(e.target.checked)} />
              <span>What they fear is out of sight</span>
            </label>
          )}
          {under("grappled") && (
            <label className="check">
              <input type="checkbox" checked={onGrappler} onChange={(e) => setOnGrappler(e.target.checked)} />
              <span>The target is the one holding them</span>
            </label>
          )}
        </div>
      )}
      {ticks.length > 0 && (
        <div className="attack-extras" role="group" aria-label="From their class and species" data-attack-extras>
          <span className="field-label">From their class and species</span>
          {ticks.map((t) => (
            <label className="check" key={t.id}>
              <input
                type="checkbox"
                checked={ticked.some((x) => x.split(":")[0] === t.id)}
                onChange={(e) => setExtras({ ...extras, [`${attacker?.personId}/${t.id}`]: e.target.checked })}
                data-attack-extra={t.id}
              />
              <span>
                {t.name}
                <span className="field-hint">{t.says}</span>
                {t.kinds && (
                  <select
                    aria-label={`${t.name}: the damage`}
                    value={extraKinds[`${attacker?.personId}/${t.id}`] ?? t.kinds[0]}
                    onChange={(e) => setExtraKinds({ ...extraKinds, [`${attacker?.personId}/${t.id}`]: e.target.value })}
                    data-attack-extra-kind={t.id}
                  >
                    {t.kinds.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                )}
              </span>
            </label>
          ))}
          {swings &&
            (second ? (
              <Field label="Who else the swing reaches">
                <select value={second.personId} onChange={(e) => setSecondId(Number(e.target.value))} data-attack-second>
                  {besides.map((s) => (
                    <option key={s.personId} value={s.personId}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <p className="muted">Nobody else is there for the swing to reach.</p>
            ))}
        </div>
      )}
      <details className="roll-fold" data-attack-hand>
        <summary>{measured ? "What else helps" : "Distance, cover and what helps"}</summary>
        <div className="form-two">
          {!measured && (
            <Field label="Cover the target has">
              <select value={cover} onChange={(e) => setCover(e.target.value as Cover)}>
                {COVERS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="How the moment leans" hint="For a reason the app does not know: a flank, a hiding place, the dark.">
            <select
              value={edge}
              onChange={(e) => {
                setEdge(e.target.value as typeof edge);
                setBecause("");
              }}
            >
              <option value="none">Neither way</option>
              <option value="advantage">Advantage</option>
              <option value="disadvantage">Disadvantage</option>
            </select>
          </Field>
        </div>
        {!measured && (
          <div className="row hp-ticks">
            <label className="check">
              <input type="checkbox" checked={close} onChange={(e) => setBeside(e.target.checked)} />
              <span>Within 5 feet of the target</span>
            </label>
            {how === "ranged" && (
              <>
                <label className="check">
                  <input type="checkbox" checked={longRange} onChange={(e) => setLongRange(e.target.checked)} />
                  <span>Beyond normal range</span>
                </label>
                {!book.shotsFree && (
                  <label className="check">
                    <input type="checkbox" checked={crowded} onChange={(e) => setCrowded(e.target.checked)} />
                    <span>Another enemy is within 5 feet of them</span>
                  </label>
                )}
              </>
            )}
          </div>
        )}
      </details>
      {plan && target && (
        <p className="check-plan" data-attack-plan>
          {plan.cannot || wield?.cannot || measured?.problem ? (
            <b data-attack-cannot>No attack. {wield?.cannot} {measured?.problem} </b>
          ) : (
            <>
              <b>{dice}</b> {signed(plan.bonus + strike.toHit - plan.penalty)} against Armor Class {plan.ac}. A hit deals {damageWords([...ownDamage, ...strike.damage, ...spellDamage])}.{" "}
            </>
          )}
          {[...plan.because, ...spellWhy, ...strike.hitWhy, ...strike.damageWhy, ...(attacker ? hitWords(sheetOf(attacker.personId), attack, how) : [])].map((line) => leaning(line, because)).map((line) => (
            <span key={line} className="fine">
              {line}{" "}
            </span>
          ))}
          {wield?.shot && !wield.cannot && (
            <span className="fine" data-attack-shot>
              {takesWhy(wield.shot)}{" "}
            </span>
          )}
          {attack.span && <span className="fine">{attack.span[0]!.toUpperCase() + attack.span.slice(1)} </span>}
          {adds.app && <span className="fine" data-rider-app>The book adds, and the app sees to it: {adds.app}</span>}
          {adds.yours && <span className="fine">The book adds, for you to see to: {adds.yours}</span>}
        </p>
      )}
      <div className={cx("roll-now", alone && "roll-now-still")}>
        <div className="roll-now-what">
          {attacker && target && (
            <p data-attack-now>
              {attacker.name} attacks <b>{target.name}</b> with <b>{attack.name}</b>
            </p>
          )}
          {plan && (
            <p className="muted" data-attack-sum>
              {plan.cannot || wield?.cannot || measured?.problem ? "It cannot be made: the reason stands above." : `${dice} ${signed(plan.bonus + strike.toHit - plan.penalty)} against Armor Class ${plan.ac}`}
            </p>
          )}
        </div>
        <div className="row">
          <Button look="primary" type="submit" disabled={working || reading === "asking" || !plan || !!plan.cannot || !!wield?.cannot || !!measured?.problem}>
            Roll the attack
          </Button>
          {alone && <Button onClick={onClose}>Close</Button>}
        </div>
      </div>
    </form>
  );
}

/** The line an attack left in the story: the words the narrator read, and the numbers for the player. */
export function AttackLine({ roll, text }: { roll: DiceRoll; text: string }) {
  const a = roll.attack;
  if (!a) return <>{text}</>;
  const numbers = [a.hit && a.damage.length > 0 ? `Damage: ${damageNumbers(a.damage)}` : "", roll.book && roll.stood ? eventNumbers(roll.book, roll.stood) : ""].filter(Boolean).join(". ");
  return (
    <Told
      dice={
        <>
          {text}
          {numbers && <span className="book-numbers"> {numbers}.</span>}
          {a.mastery?.save && ` Constitution saving throw ${a.mastery.save.dice.join(" and ")}, ${signed(a.mastery.save.bonus)}, against ${a.mastery.save.dc}.`}
          {(roll.own ?? []).flatMap((o) => o.done).map((d) => d.save && ` ${d.name}: ${ABILITY_NAME[d.save.ability as Ability] ?? d.save.ability} saving throw ${d.save.dice.length > 0 ? d.save.dice.join(" and ") : "without a roll"}, ${signed(d.save.bonus)}, against ${d.save.dc}.`)}
          {a.because.length > 0 && <span className="book-because"> {a.because.join(" ")}</span>}
          <HeldNote roll={roll} />
        </>
      }
    >
      {a.chance && `${a.chance} `}
      {roll.lifts && pickedSays(roll, a.who) && `${pickedSays(roll, a.who)} `}
      <b>{a.who}</b> {strikeWords(a)} <b>{a.target}</b> with {a.name}.{roll.answered && ` ${roll.answered} answered it.`}{a.mastery?.name === "Graze" && ` ${a.mastery.says}`}{roll.book && (roll.book.type === "damage" && roll.book.taken <= 0 ? " It does no harm." : ` ${didWords(roll.book)}.`)}
      {roll.book && roll.stood && ` ${a.target} ${afterWords(roll.stood)}.`}
      {roll.gives && fellSays(roll) && ` ${fellSays(roll)}`}
      {a.mastery?.says && a.mastery.name !== "Graze" && ` ${a.mastery.says}`}
      {a.lays && ` ${a.lays}`}
      {a.step && ` ${a.step}`}
      {(roll.own ?? []).flatMap((o) => o.done).map((d) => d.says && ` ${d.name}: ${d.says}`)}
      {roll.held && ` ${heldLine(roll.held)}`}
      {roll.inspired && ` ${againWords(roll.inspired)}`}
      {roll.mended && <span data-mended> {mendWords(roll.mended)}</span>}
      {a.hit && a.rider && <span className="fine book-rider"> The book adds, for you to see to: {a.rider}</span>}
    </Told>
  );
}

// ---- the attacks on a sheet ----------------------------------------------------------

const REACH_NAME: Record<AttackReach, string> = { melee: "By hand", ranged: "From a distance", either: "Either way" };

/**
 * The attacks a sheet keeps, with three ways to add one: from the book's
 * weapons, by hand, or (outside this part) with everything else a stat block
 * gives. `sheet` is the sheet as the boxes above stand now, or null while one
 * of them holds no number.
 */
export function SheetAttacks({ attacks, onChange, sheet }: { attacks: Attack[]; onChange: (next: Attack[]) => void; sheet: Pick<Sheet, "scores" | "proficiency"> | null }) {
  const full = attacks.length >= ATTACKS_MOST;
  const taken = (name: string): boolean => attacks.some((a) => a.name.toLowerCase() === name.trim().toLowerCase());
  const add = (a: Attack): void => onChange([...attacks, a]);
  return (
    <div className="sheet-attacks" role="group" aria-label="Attacks" data-sheet-attacks>
      <span className="field-label">Attacks</span>
      <span className="field-hint">
        What they strike with. Each keeps the numbers it was given: change a score above and an attack worked out from it must be added again.
      </span>
      {attacks.length === 0 && <p className="muted">None of their own yet.</p>}
      {attacks.map((a) => (
        <div key={a.name} className="sheet-attack" data-attack-of={a.name}>
          <span>
            {attackWords(a)}
            {a.rider && <span className="fine"> {a.rider}</span>}
          </span>
          <Button small look="quiet" aria-label={`Take away ${a.name}`} onClick={() => onChange(attacks.filter((x) => x !== a))}>
            Take away
          </Button>
        </div>
      ))}
      {sheet && <p className="fine">Everyone also has the {attackWords(unarmedStrike(sheet))}</p>}
      {full ? (
        <p className="muted">A sheet holds at most {ATTACKS_MOST} attacks.</p>
      ) : (
        <>
          <FromWeapon sheet={sheet} taken={taken} onAdd={add} />
          <ByHand taken={taken} onAdd={add} />
        </>
      )}
    </div>
  );
}

function FromWeapon({ sheet, taken, onAdd }: { sheet: Pick<Sheet, "scores" | "proficiency"> | null; taken: (name: string) => boolean; onAdd: (a: Attack) => void }) {
  const [open, setOpen] = useState(false);
  const [weapons, setWeapons] = useState<WeaponEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [id, setId] = useState("");
  const [proficient, setProficient] = useState(true);
  const [twoHands, setTwoHands] = useState(false);

  useEffect(() => {
    if (!open || weapons) return;
    let gone = false;
    api
      .rulebookEntries("weapon")
      .then((found) => {
        if (!gone) setWeapons(found.filter((e): e is WeaponEntry => e.kind === "weapon"));
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [open, weapons]);

  const weapon = weapons?.find((w) => w.id === id) ?? null;
  const versatile = weapon?.properties.some((p) => p.startsWith("Versatile")) ?? false;
  const made = weapon && sheet ? attackFromWeapon(weapon, sheet, { proficient, twoHands: versatile && twoHands }) : null;
  return (
    <details className="sheet-from-armor" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-add-weapon>
      <summary>
        <span className="field-label">Add a weapon from the rule book</span>
      </summary>
      {error && <Notice>{error}</Notice>}
      {!weapons && !error && <p className="muted">Opening the rule book...</p>}
      {weapons && !sheet && <p className="muted">Fill in the six scores and the Proficiency Bonus first: a weapon's numbers come from them.</p>}
      {weapons && sheet && (
        <>
          <div className="form-two">
            <Field label="Weapon">
              <select value={id} onChange={(e) => setId(e.target.value)}>
                <option value="">Choose one</option>
                {weapons.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.damage})
                  </option>
                ))}
              </select>
            </Field>
            <div className="field">
              <label className="check">
                <input type="checkbox" checked={proficient} onChange={(e) => setProficient(e.target.checked)} />
                <span>Proficient with it</span>
              </label>
              {versatile && (
                <label className="check">
                  <input type="checkbox" checked={twoHands} onChange={(e) => setTwoHands(e.target.checked)} />
                  <span>Held in two hands</span>
                </label>
              )}
            </div>
          </div>
          {made && (
            <p className="check-plan" data-weapon-made>
              {attackWords(made)} <span className="fine">{made.rider}</span>
            </p>
          )}
          {made && taken(made.name) && <p className="muted">They already have an attack called {made.name}. Take that one away first.</p>}
          <div className="row">
            <Button
              small
              disabled={!made || taken(made.name)}
              onClick={() => {
                if (made) onAdd(made);
                setId("");
              }}
            >
              Add this weapon
            </Button>
          </div>
        </>
      )}
    </details>
  );
}

function ByHand({ taken, onAdd }: { taken: (name: string) => boolean; onAdd: (a: Attack) => void }) {
  const [name, setName] = useState("");
  const [reach, setReach] = useState<AttackReach>("melee");
  const [bonus, setBonus] = useState("0");
  const [dice, setDice] = useState("");
  const [kind, setKind] = useState<DamageType | "">("");
  const [rider, setRider] = useState("");
  const n = /^[+-]?\d+$/.test(bonus.trim()) ? Number(bonus.trim()) : Number.NaN;
  const part = dice.trim() === "" ? null : readDice(dice, kind);
  const problem =
    name.trim() === ""
      ? ""
      : taken(name)
        ? `They already have an attack called ${name.trim()}.`
        : !(n >= ATTACK_BONUS_LOW && n <= ATTACK_BONUS_HIGH)
          ? `The bonus is a whole number from ${ATTACK_BONUS_LOW} to ${ATTACK_BONUS_HIGH}.`
          : part === undefined
            ? 'Write the damage as dice and a number, such as "1d8 + 3", or leave it empty for none.'
            : "";
  const ready = name.trim() !== "" && problem === "";
  return (
    <details className="sheet-from-armor" data-add-attack>
      <summary>
        <span className="field-label">Add an attack by hand</span>
      </summary>
      <div className="form-two">
        <Field label="Name of the attack">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={ATTACK_NAME_MOST} />
        </Field>
        <Field label="Made">
          <select value={reach} onChange={(e) => setReach(e.target.value as AttackReach)}>
            {(Object.keys(REACH_NAME) as AttackReach[]).map((r) => (
              <option key={r} value={r}>
                {REACH_NAME[r]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="form-two">
        <Field label="Bonus to hit">
          <input value={bonus} onChange={(e) => setBonus(e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="Damage" hint='Dice and what is added, such as "1d8 + 3".'>
          <input value={dice} onChange={(e) => setDice(e.target.value)} />
        </Field>
      </div>
      <div className="form-two">
        <Field label="Type of its damage">
          <select value={kind} onChange={(e) => setKind(e.target.value as DamageType | "")}>
            <option value="">No type</option>
            {DAMAGE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What else it does" hint="Shown to you after a hit. The app does not play it.">
          <input value={rider} onChange={(e) => setRider(e.target.value)} maxLength={ATTACK_RIDER_MOST} />
        </Field>
      </div>
      {problem && <p className="muted">{problem}</p>}
      <div className="row">
        <Button
          small
          disabled={!ready}
          onClick={() => {
            onAdd({ name: name.trim(), reach, span: "", bonus: n, damage: part ? [part] : [], rider: rider.trim() });
            setName("");
            setDice("");
            setRider("");
          }}
        >
          Add this attack
        </Button>
      </div>
    </details>
  );
}
