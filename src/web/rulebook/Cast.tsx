// Playing by the rule book, the Full way: spells. The panel on the play
// screen that casts one, the line a casting leaves in the story, and the
// spellcasting part of a person's sheet. The app spends the slot and does the
// rolling; this only asks for it and says what will be rolled beforehand.

import { STORM_DOES, STORM_TICK, stormDice } from "../../shared/rulebook-storm.ts";
import type { ClassKey } from "../../shared/rulebook-classkeys.ts";
import { EYEBITE } from "../../shared/rulebook-mind.ts";
import { isBead } from "../../shared/rulebook-bead.ts";
import { areaCast, areaWords, spellArea } from "../../shared/rulebook-zone.ts";
import { steersBonus } from "../../shared/rulebook-area.ts";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { againWords } from "../../shared/rulebook-inspire.ts";
import { mendWords } from "../../shared/rulebook-mend.ts";
import { damageNumbers } from "../../shared/rulebook-attack.ts";
import { eventNumbers } from "../../shared/rulebook-full.ts";
import { givenWords } from "../../shared/rulebook-lasting.ts";
import { shareShots, shotCount, shotsWords } from "../../shared/rulebook-shots.ts";
import { afterWords, castResultWords, didWords, givenShort } from "../../shared/rulebook-short.ts";
import { COVEN, COVEN_SHEET } from "../../shared/rulebook-coven.ts";
import { classStateOf } from "../../shared/rulebook-classes.ts";
import type { BookEvent, DamageType } from "../../shared/rulebook-full.ts";
import { NO_META, TRANSMUTE_TYPES, metaAsked, metaShort, type MetaAsk } from "../../shared/rulebook-metamagic.ts";
import { ABILITIES, ABILITY_NAME, plainSheet, signed, type RulebookPlay } from "../../shared/rulebook-play.ts";
import type { Ability, SpellEntry } from "../../shared/rulebook.ts";
import {
  castHead,
  glancedSays,
  castHolds,
  heldLine,
  CASTER_LEVEL_MAX,
  SLOTS_MOST,
  SLOT_LEVELS,
  castCost,
  effectDice,
  effectWords,
  heldNumbers,
  type CastRequest,
  type Casting,
  type SpellView,
  quickSays,
  quickTakes,
} from "../../shared/rulebook-spells.ts";
import { giftTick, giftsLeft } from "../../shared/rulebook-strikes.ts";
import { perName } from "../../shared/rulebook-spell-list.ts";
import { canTakeOffSpell, type SpellHold } from "../../shared/rulebook-spell-swap.ts";
import type { FilledCast, Which } from "../../shared/rulebook-whichblow.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { api } from "../api.ts";
import { Button, Field, Fold, NumberInput } from "../ui.tsx";
import { cx } from "../lib.ts";
import { Choice, Pick, ReadLine, leaning, pressedChoice, useFilled } from "./Filled.tsx";
import { WISH } from "../../shared/rulebook-free.ts";
import { SEEN_KEEPS } from "../../shared/rulebook-sight.ts";
import { kindKeeps, kindRule } from "../../shared/rulebook-kind.ts";
import { onHit, onHitKeeps } from "../../shared/rulebook-on-hit.ts";
import { WAITS_KEEPS, goesOn, goesWords } from "../../shared/rulebook-goes-on.ts";
import { SAVED_AT_START, savedAtStart, savedAtEnd, SAVED_AT_END } from "../../shared/rulebook-spell-leaves.ts";
import { SpellChooser } from "./SpellList.tsx";
import { BookWords } from "./BookWords.tsx";
import { useSpellWords } from "./spellWords.ts";
import { MetaTicks } from "./Metamagic.tsx";
import { HeldNote, Told } from "./Told.tsx";
import { ChoiceSelect, EachChoice, choiceFor, choicesFor } from "./SpellChoice.tsx";

// ---- the Cast screen, and the same form on a fight's screen --------------------------

const levelName = (level: number): string => (level === 0 ? "Cantrips" : `Level ${level}`);

function payWords(s: SpellView): string {
  if (s.quick) return `${s.quick.name}, ${quickTakes(s.quick)}: it costs no spell slot${s.quick.often ? `, and can be used ${s.quick.often}${s.quick.left !== null && s.quick.left > 0 && s.quick.often.endsWith("a day") ? ` (${s.quick.left} left)` : ""}` : ""}.`;
  if (s.how === "cantrip") return "A cantrip: it costs no spell slot.";
  if (s.how === "will") return "Cast at will: it costs no spell slot.";
  if (s.coven) return `${COVEN}: ${s.left > 0 ? "once a day" : "cast already today"}. It costs no spell slot.`;
  if (s.how === "day") return s.left > 0 ? `Cast by the day: ${s.left} left today. It costs no spell slot.` : "Cast by the day, and none are left today.";
  return "";
}

/** What a spell is cast with. On the screen that opens over the story, `onWhich` fills it in from the story, and it is gone once the spell is cast. */
export function CastForm({
  book,
  onCast,
  onClose,
  over: screen,
}: {
  book: RulebookPlay;
  onCast: (input: CastRequest) => Promise<boolean>;
  onClose: () => void;
  /** Set on the screen over the story, which has a way out of its own. */
  over?: { onWhich: () => Promise<Which<FilledCast>> };
}) {
  const spellWords = useSpellWords();
  const casters = (book.casting ?? []).filter((c) => (book.standing ?? []).find((s) => s.personId === c.personId)?.standing.state === "up");
  const fight = book.fight ?? null;
  const [casterId, setCasterId] = useState((casters.find((c) => c.personId === fight?.turn) ?? casters[0])?.personId ?? 0);
  const caster = casters.find((c) => c.personId === casterId) ?? casters[0];
  const [picked, setPicked] = useState("");
  // Divine Intervention: any Cleric spell of level 5 or lower, theirs or not. None of them is picked by itself: it is
  // there once before a Long Rest (docs/rulebook.md R151).
  const [asksGod, setAsksGod] = useState(false);
  const divine = asksGod && !!caster?.divine;
  const listed = (divine ? caster?.divine : caster?.spells) ?? [];
  const spell = listed.find((s) => s.name === picked) ?? (divine ? undefined : listed[0]);
  const [slot, setSlot] = useState(0);
  const [targets, setTargets] = useState<number[]>([]);
  // For darts, rays and beams: how many more than one of them somebody is to get.
  const [extra, setExtra] = useState<Record<number, number>>({});
  const [asRitual, setRitual] = useState(false);
  // A Ritual in a Wizard's spellbook that is not prepared is cast as a Ritual, and no other way (Ritual Adept).
  const ritual = asRitual || spell?.bookOnly === true;
  // A spell a feature lets them cast without a spell slot is cast that way first, unless they would rather spend one.
  const [asksSlot, setAsksSlot] = useState<boolean | null>(null);
  const [plain, setPlain] = useState(false);
  const [asksAgain, setAgain] = useState<boolean | null>(null);
  // One that Divine Intervention cast and is not on their sheet is there only to be rolled again.
  // What is in their hand already is there to strike with (docs/rulebook.md R246).
  const going = divine ? undefined : spell?.going;
  const again = spell?.lent === "roll" || ((asksAgain ?? going?.waits === true) && !divine && spell?.lent !== "aim");
  // What the spell's words have the caster choose: Guidance's skill, Resistance's damage type, Hex's ability.
  const [choice, setChoice] = useState("");
  const [each, setEach] = useState<Record<number, string>>({});
  const [over, setOver] = useState(false);
  const [gifted, setGifted] = useState(false);
  const [byPoints, setByPoints] = useState(false);
  const [turned, setTurned] = useState(false);
  const [storm, setStorm] = useState<boolean | null>(null);
  // A Sorcerer's Metamagic for this casting: the options ticked, and what some of them ask besides.
  const [metaAsk, setMetaAsk] = useState<MetaAsk>(NO_META);
  const [edge, setEdge] = useState<"none" | "advantage" | "disadvantage">("none");
  const [working, setWorking] = useState(false);
  /** What in the story makes the moment lean, where the story was what said so. */
  const [because, setBecause] = useState("");
  const { reading, touched } = useFilled(screen && !fight && casters.some((c) => c.spells.length > 0) ? screen.onWhich : undefined, (f: FilledCast) => {
    setCasterId(f.personId);
    setPicked(f.spell);
    setTargets(f.targets);
    setSlot(f.slot);
    // A slot the player named is spent, though the spell could be cast without one.
    if (f.slot > 0) setAsksSlot(true);
    setRitual(f.ritual);
    setEdge(f.edge);
    setBecause(f.because);
  });
  // The list of spells waits folded while the story is read, and opens where the story names none. It never shuts by itself.
  const [listing, setListing] = useState(reading === "off");
  const unnamed = typeof reading !== "string";
  useEffect(() => {
    if (unnamed) setListing(true);
  }, [unnamed]);
  const ref = useRef<HTMLFormElement>(null);
  const alone = !screen;

  useEffect(() => {
    // The screen over the story sees to both itself.
    if (!alone) return;
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, alone]);

  if (!caster) {
    return (
      <form ref={ref} className={cx("form cast-form", alone && "popover")} aria-label="Cast" onSubmit={(e) => e.preventDefault()}>
        <p className="muted">Nobody here who is on their feet has spellcasting on their sheet. A class that casts spells brings it: a sheet opens from the person's own page, under Characters.</p>
        {alone && (
          <div className="row">
            <Button onClick={onClose}>Close</Button>
          </div>
        )}
      </form>
    );
  }

  // A spell for the dead is cast at them and at nobody else (Revivify); every other spell at whoever is not dead.
  const forDead = spell?.dead === true && !plain && !again;
  const people = (book.standing ?? []).filter((s) => (s.standing.state === "dead") === forDead);
  const freeLeft = spell && spell.how === "slot" ? (spell.free ?? 0) : 0;
  // A subclass of the world's own can have another way to cast it now, which the app takes by itself.
  const way = spell?.way && !again && !(ritual && spell.ritual) ? spell.way : undefined;
  const mayPoints = !!spell?.points && spell.points.left >= spell.points.cost && !way?.free && !again && !(ritual && spell.ritual);
  const points = mayPoints && byPoints;
  // One casting for several spells is kept until it is asked for; a spell's own goes before a spell slot does.
  const withSlot = asksSlot ?? (spell?.freeBy?.shared === true && caster.slots.some((s) => s.left > 0 && s.level >= spell.level));
  const free = freeLeft > 0 && !points && !way?.free && !withSlot && !again && !(ritual && spell?.ritual);
  const bySlot = !!spell && spell.how === "slot" && !(ritual && spell.ritual) && !again && !free && !points && !way?.free;
  const open = caster.slots.filter((s) => s.left > 0 && spell && s.level >= spell.level);
  const levels = [...new Set(open.map((s) => s.level))].sort((a, b) => a - b);
  const slotLevel = bySlot ? (levels.includes(slot) ? slot : (levels[0] ?? 0)) : spell ? spell.asLevel || spell.level : 0;
  // A saving throw the spell asks for later is not made at the casting: it waits for "It is already cast".
  const later = !!spell?.effect && spell.effect.when !== "cast" && !again;
  /** It strikes nobody as it is cast: it is in their hand then. */
  const waits = later && goesOn(spell.name)?.waits === true;
  const effect = spell && !plain && !later ? spell.effect : null;
  // Call Lightning: as the story has it, until whoever casts says otherwise (docs/rulebook.md R272).
  const inStorm = spell?.storm === undefined ? false : again ? spell.storm : (storm ?? spell.storm);
  const dice = effect && spell ? effectDice(effect, { above: (spell.level > 0 ? Math.max(0, slotLevel - spell.level) : 0) + stormDice({ storm: inStorm }), casterLevel: caster.level, modifier: (spell.own ?? caster).modifier }) : { damage: [], heal: null };
  // A subclass of the world's own can turn the damage of their spells into another type.
  const turns = caster.turns && dice.damage.length > 0 && !spell?.own ? caster.turns : undefined;
  // A spell the app keeps for as long as it is held (src/shared/rulebook-held.ts): a Hex or a Hunter's Mark is for
  // another creature, and is put on a new one when that one has dropped.
  const onOther = !!spell?.held && !!spell.named && !plain;
  const moving = !!spell?.moves && again && !plain;
  // Held in a fight, a spell whose area its caster moves (Moonbeam) is moved by rolling it again (docs/rulebook.md R112).
  const steers = !!spell?.steers && !!fight && caster.holding === spell.name;
  // Eyebite turned on somebody else is one of the three as the first was (docs/rulebook.md R164).
  const needsChoice = !!spell?.choice && (!again || spell.name === EYEBITE) && !plain;
  // A spell cast as a blow lands names nobody: it is for the one who was hit (docs/rulebook.md R134).
  const strike = spell && !again && !plain ? onHit(spell.name) : undefined;
  // A Reaction spell set off by damage is for whoever dealt it, and with one to name nobody has to be (R148).
  const answers = way?.at?.length === 1;
  // An invocation casts it on its caster and on nobody else (docs/rulebook.md R255).
  const onSelf = !again && !plain && (!!spell?.onSelf || (free && spell?.freeBy?.self === true));
  const aimed = onSelf ? [caster.personId] : strike || answers ? [] : targets.filter((t) => people.some((p) => p.personId === t) && !((effect?.attack || onOther) && t === caster.personId));
  const spent = bySlot && levels.length === 0;
  const noneLeft = !!spell && spell.how === "day" && spell.left <= 0 && !again;
  // Metamagic changes a spell as it is cast: there is none for one cast before.
  const metaView = !again ? caster.meta : undefined;
  const chosen = choiceFor(spell?.choice, choice, aimed);
  const others = aimed.filter((t) => t !== caster.personId);
  const meta = metaView && spell ? metaAsked(metaView, metaAsk, { ...(spell.unfit ? { unfit: spell.unfit } : {}), rolls: !!effect, aimed: others, kinds: dice.damage.map((p) => p.kind) }) : null;
  // What will be rolled, in words: with the damage type Transmuted Spell makes it.
  const becomes = meta?.request.transmuted as DamageType | undefined;
  const shown = becomes ? { ...dice, damage: dice.damage.map((p) => ((TRANSMUTE_TYPES as readonly string[]).includes(p.kind) ? { ...p, kind: becomes } : p)) } : dice;
  const will = effectWords(effect, shown, { dc: (spell?.own ?? caster).dc, bonus: (spell?.own ?? caster).bonus });
  // The number of creatures the spell's own words give it, with one more for each spell slot level above its own, and
  // one more again for Twinned Spell.
  const most = spell?.most && !again && !plain ? spell.most + (spell.more && spell.level > 0 ? Math.max(0, slotLevel - spell.level) + (meta?.ids.includes("twinned-spell") ? 1 : 0) : 0) : 0;
  // Darts, rays and beams: one for each creature ticked, the rest where the player puts them; what they leave goes
  // round those ticked in their order, as the app shares them out (src/shared/rulebook-shots.ts).
  const shots = spell?.shots && effect ? spell.shots : undefined;
  const shotTotal = shots && spell ? shotCount(shots, { level: spell.level, slot: slotLevel, casterLevel: caster.level }) : 0;
  const named: number[] = [...aimed];
  if (shots) for (const t of aimed) for (let i = 0; i < (extra[t] ?? 0) && named.length < shotTotal; i++) named.push(t);
  const shared = shots && aimed.length > 0 ? shareShots(shotTotal, named) : null;
  const sharedOut = shared && "to" in shared ? shared.to : null;
  const tooMany = (most > 0 && aimed.length > most) || (!!shots && aimed.length > shotTotal);
  // Why no new spell is cast now, as the server would say it: a Rage, armour they lack training with, a Beast's form.
  // What a spell cast before still does is rolled all the same.
  const barred = again && !plain ? "" : (caster.barred ?? spell?.barred ?? "");
  const ready = !!spell && !barred && !spent && !noneLeft && (!effect || !!strike || answers || aimed.length > 0) && !tooMany && (!needsChoice || chosen !== "" || !!spell.choice?.none) && (!onOther || (moving ? aimed.length === 1 : aimed.length > 0)) && (!spell.named || !!spell.held || plain || !!strike || aimed.length > 0) && !meta?.problem;
  // An Evoker's Overchannel, from Wizard level 14: for a spell that deals damage, cast with a spell slot of level 1 to 5.
  const mayOver = caster.overchannel !== undefined && bySlot && slotLevel >= 1 && slotLevel <= 5 && dice.damage.length > 0;
  const overNow = mayOver && over;
  // A Goliath's Fire's Burn, Frost's Chill or Hill's Tumble goes with a spell attack that hits.
  const gift = effect?.attack ? giftTick(classStateOf(book.sheets[caster.personId] ?? plainSheet()), giftsLeft((book.uses ?? []).find((u) => u.personId === caster.personId))) : null;

  function submit(e: FormEvent): void {
    e.preventDefault();
    if (!spell || !ready || !caster) return;
    setWorking(true);
    void onCast({
      personId: caster.personId,
      spell: spell.name,
      slot: bySlot ? slotLevel : 0,
      targets: sharedOut ? sharedOut.flatMap((x) => Array.from({ length: x.count }, () => x.id)) : aimed,
      ritual: ritual && spell.ritual && spell.how === "slot" && !again,
      free,
      ...(divine ? { divine: true } : {}),
      plain,
      again: again && !plain,
      ...(needsChoice && chosen ? { choice: chosen, ...choicesFor(spell.choice, each, aimed) } : {}),
      advantage: edge === "advantage",
      disadvantage: edge === "disadvantage",
      ...(points ? { points: true } : {}),
      ...(spell.storm !== undefined && !again ? { storm: inStorm } : {}),
      ...(turns && turned ? { turned: true } : {}),
      ...(overNow ? { overchannel: true } : {}),
      ...(gift && gifted ? { gift: true } : {}),
      ...(meta?.request ?? {}),
    }).then((ok) => {
      if (ok && screen) {
        onClose();
        return;
      }
      setWorking(false);
      if (ok) {
        setAgain(null);
        setOver(false);
        setGifted(false);
        // A choice that may be left unsaid was for that casting: the next one says its own.
        if (spell.choice?.none) setChoice("");
        // The points are spent: the next casting asks for its own.
        setMetaAsk(NO_META);
        setAsksSlot(null);
        // It is there once: what is cast next is a spell of their own.
        setAsksGod(false);
      }
    });
  }

  const byLevel = [...new Set(listed.map((s) => s.level))];
  const list = (
    <details className="roll-fold cast-spells" open={listing || !spell} onToggle={(e) => setListing(e.currentTarget.open)} data-cast-spells>
      <summary>{listing || !spell ? "Which spell" : "Pick another spell"}</summary>
      <div role="group" aria-label="Which spell">
        {byLevel.map((level) => (
          <section key={level}>
            <span className="field-label">{levelName(level)}</span>
            <div className="roll-choices">
              {listed
                .filter((s) => s.level === level)
                .map((s) => (
                  <Choice key={s.name} name={s.name} {...(s.bookOnly ? { note: "Ritual" } : s.lent ? { note: "Cast already" } : {})} about={`${s.meta} ${spellWords.get(s.name) ?? ""}`.trim()} picked={s.name === spell?.name} onPick={() => { setPicked(s.name); setAsksSlot(null); }} />
                ))}
            </div>
          </section>
        ))}
      </div>
    </details>
  );
  return (
    <form ref={ref} className={cx("form cast-form", alone && "popover")} aria-label="Cast" onSubmit={submit} onChange={touched} onClickCapture={(e) => pressedChoice(e) && touched()}>
      <ReadLine reading={reading} what="spell" press="Cast it" />
      {casters.length > 1 && (
        <Pick
          label="Who casts"
          options={casters.map((c) => ({ id: c.personId, name: c.name }))}
          value={caster.personId}
          onPick={(id) => {
            setCasterId(id);
            setPicked("");
            setAsksSlot(null);
            setAsksGod(false);
          }}
        />
      )}
      <p className="fine cast-slots" data-cast-slots>
        Spell save DC {caster.dc}, {signed(caster.bonus)} to hit with a spell.{" "}
        {caster.slots.length > 0 ? `Spell slots left: ${caster.slots.map((s) => `${s.left} of ${s.of} at level ${s.level}${s.pact ? " (Pact Magic)" : ""}`).join(", ")}.` : "No spell slots."}
        {caster.holding && <span data-cast-holding> Concentrating on {caster.holding}.</span>}
      </p>
      {caster.divine && (
        <label className="check">
          <input
            type="checkbox"
            checked={divine}
            onChange={(e) => {
              setAsksGod(e.target.checked);
              setPicked("");
              setAsksSlot(null);
              setListing(true);
            }}
            data-cast-divine
          />
          <span>
            Divine Intervention
            <span className="field-hint">Any Cleric spell of level 5 or lower{caster.divine.some((s) => s.name === WISH) ? ", or a Wish" : ""}, in one Magic action and with no spell slot. Once before a Long Rest.</span>
          </span>
        </label>
      )}
      {!spell && divine ? (
        list
      ) : !spell ? (
        <p className="muted">{caster.name} has no spells on their sheet yet. They are chosen on their sheet, which opens from their own page under Characters.</p>
      ) : (
        <>
          {list}
          <h3 data-cast-spell>{spell.name}</h3>
          <p className="fine" data-cast-meta>
            {spell.meta}{" "}
            {spell.own && (
              <span data-cast-own>
                Cast with {ABILITY_NAME[spell.own.ability]}: spell save DC {spell.own.dc}, {signed(spell.own.bonus)} to hit.{" "}
              </span>
            )}
            {!spell.section.startsWith("own-spell:") && <a href={`#/rulebook/${spell.section.split("/").map(encodeURIComponent).join("/")}`}>Read it in the rule book</a>}
          </p>
          {spell.section.startsWith("own-spell:") && (
            <Fold startsOpen={false} data-cast-own-words>
              <summary>Read what it does</summary>
              <BookWords section={spell.section} />
            </Fold>
          )}
          <div className="form-two">
            {bySlot ? (
              <Field label="Spell slot" hint={spent ? `No spell slot of level ${spell.level} or higher is left.` : undefined}>
                <select value={slotLevel} onChange={(e) => setSlot(Number(e.target.value))} disabled={spent}>
                  {spent && <option value={0}>None left</option>}
                  {levels.map((level) => (
                    <option key={level} value={level}>
                      Level {level}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <p className="fine cast-pay" data-cast-pay>
                {divine
                  ? spell.name === WISH ? "Divine Intervention: one Magic action, and no spell slot. After a Wish it is gone for 2d4 Long Rests." : "Divine Intervention: one Magic action, no spell slot and no Material components."
                  : again
                  ? "Cast before: nothing more is spent."
                  : ritual && spell.ritual
                    ? `Cast as a Ritual: it takes 10 minutes longer and costs no spell slot.${spell.bookOnly ? " It is read from the spellbook, and needs no preparing: Ritual Adept." : ""}`
                    : way?.free
                      ? "It costs no spell slot now."
                      : points
                        ? `Cast for ${spell.points!.cost} of ${spell.points!.name}: no spell slot.`
                        : free
                      ? spell.freeBy?.self ? `Cast without a spell slot: ${spell.freeBy.feature}.` : spell.freeBy ? `Cast without a spell slot: ${spell.freeBy.feature}, once before ${spell.freeBy.back}.` : `Cast without a spell slot: ${freeLeft === 1 ? "once more" : `${freeLeft} more times`} before a Long Rest.`
                      : payWords(spell)}
              </p>
            )}
            {needsChoice && (
              <Field label={spell.choice!.ratings ? "The form they take" : `The ${spell.choice!.what} it is for`}>
                <ChoiceSelect choice={spell.choice!} value={chosen} onChange={setChoice} aimed={aimed} empty="Choose one" />
                <EachChoice choice={spell.choice!} each={each} onChange={setEach} aimed={aimed} nameOf={(id) => people.find((p) => p.personId === id)?.name ?? ""} />
              </Field>
            )}
            {effect && !effect.sure && (
              <Field label="How the moment leans" hint={effect.attack ? (shots ? `For each ${shots.one}'s attack roll.` : "For the spell attack.") : "For the saving throws."}>
                <select value={edge} onChange={(e) => {
                  setEdge(e.target.value as typeof edge);
                  setBecause("");
                }}>
                  <option value="none">Neither way</option>
                  <option value="advantage">Advantage</option>
                  <option value="disadvantage">Disadvantage</option>
                </select>
              </Field>
            )}
          </div>
          <div className="cast-targets" role="group" aria-label="Cast at">
            <span className="field-label">
              Cast at
              {most > 0 && (
                <span className="field-hint" data-cast-most data-over={tooMany ? "" : undefined}>
                  {" "}
                  {most === 1 ? "One creature." : `At most ${most} creatures.`}
                </span>
              )}
              {spell.held && !spell.named && !again && !plain && aimed.length === 0 && (
                <span className="field-hint" data-cast-self>
                  {" "}
                  With nobody ticked it is on {caster.name}.
                </span>
              )}
              {shots && (
                <span className="field-hint" data-cast-shots-most data-over={tooMany ? "" : undefined}>
                  {" "}
                  {shotTotal === 1 ? `One ${shots.one}: one creature.` : `${shotsWords(shots, shotTotal)[0]!.toUpperCase()}${shotsWords(shots, shotTotal).slice(1)}, at one creature or shared out.`}
                </span>
              )}
              {strike && (
                <span className="field-hint" data-cast-strike-at>
                  {" "}
                  The one who was hit: nobody is ticked for it.
                </span>
              )}
            </span>
            <div className="row hp-ticks">
              {(strike ? [] : onSelf ? people.filter((p) => p.personId === caster.personId) : people).map((p) => (
                <label className="check" key={p.personId}>
                  <input
                    type="checkbox"
                    checked={onSelf || targets.includes(p.personId)}
                    disabled={onSelf || (!!effect?.attack || onOther) && p.personId === caster.personId}
                    onChange={(e) => setTargets(e.target.checked ? [...targets, p.personId] : targets.filter((t) => t !== p.personId))}
                  />
                  <span>{p.name}</span>
                </label>
              ))}
            </div>
          </div>
          {book.map && !again && !plain && spellArea(spell.name) && (
            <p className="fine" data-cast-area>
              On the map {spell.name} is {areaWords(areaCast(spell.name, slotLevel, chosen)!)}.{" "}
              {areaCast(spell.name, slotLevel, chosen)!.rides
                ? `It is around ${caster.name} from then on, and goes where they go.`
                : "From here the app puts it where it catches whoever is ticked, and everyone else who stands in it is caught too. To choose the place yourself, press Cast on the fight's own screen."}
            </p>
          )}
          {shots && sharedOut && shotTotal > 1 && (
            <div className="row hp-ticks" role="group" aria-label={`How many ${shots.one}s each`} data-cast-shots>
              {sharedOut.map((x) => {
                const name = people.find((p) => p.personId === x.id)?.name ?? "";
                return (
                  <span className="check" key={x.id} data-cast-shot={x.id}>
                    <Button small disabled={(extra[x.id] ?? 0) === 0} aria-label={`One ${shots.one} less at ${name}`} onClick={() => setExtra({ ...extra, [x.id]: Math.max(0, (extra[x.id] ?? 0) - 1) })}>
                      −
                    </Button>
                    <span data-cast-shot-count>
                      {name}: {x.count}
                    </span>
                    <Button small disabled={named.length >= shotTotal} aria-label={`One ${shots.one} more at ${name}`} onClick={() => setExtra({ ...extra, [x.id]: (extra[x.id] ?? 0) + 1 })}>
                      +
                    </Button>
                  </span>
                );
              })}
            </div>
          )}
          {way && (
            <p className="fine" data-cast-way>
              {way.says}
            </p>
          )}
          {metaView && meta && (
            <MetaTicks
              view={metaView}
              asked={meta}
              ask={metaAsk}
              onAsk={setMetaAsk}
              aimed={people.filter((p) => others.includes(p.personId)).map((p) => ({ personId: p.personId, name: p.name }))}
              seeking={metaView.options.some((o) => o.id === "seeking-spell")}
            />
          )}
          <div className="row hp-ticks">
            {mayPoints && (
              <label className="check">
                <input type="checkbox" checked={byPoints} onChange={(e) => setByPoints(e.target.checked)} data-cast-points />
                <span>
                  For {spell.points!.cost} of {spell.points!.name}, and no spell slot{" "}
                  <span className="field-hint">{spell.points!.left} left.</span>
                </span>
              </label>
            )}
            {spell.storm !== undefined && !again && !plain && (
              <label className="check">
                <input type="checkbox" checked={inStorm} onChange={(e) => setStorm(e.target.checked)} data-cast-storm />
                <span>
                  {STORM_TICK}{" "}
                  <span className="field-hint">{STORM_DOES}.</span>
                </span>
              </label>
            )}
            {turns && (
              <label className="check">
                <input type="checkbox" checked={turned} onChange={(e) => setTurned(e.target.checked)} data-cast-turned />
                <span>Its damage is {turns}</span>
              </label>
            )}
            {spell.ritual && spell.how === "slot" && (
              <label className="check">
                <input type="checkbox" checked={ritual} onChange={(e) => setRitual(e.target.checked)} disabled={again || spell.bookOnly} data-cast-ritual />
                <span>As a Ritual{spell.bookOnly ? ": in the spellbook and not prepared, so it is cast no other way" : ""}</span>
              </label>
            )}
            {freeLeft > 0 && (
              <label className="check">
                <input type="checkbox" checked={withSlot} onChange={(e) => setAsksSlot(e.target.checked)} disabled={again} data-cast-with-slot />
                <span>{spell.freeBy?.self ? "With a spell slot, on whoever they like" : spell.freeBy ? `Spend a spell slot, and keep ${spell.freeBy.feature}` : "Spend a spell slot instead"}</span>
              </label>
            )}
            {spell.effect && (
              <label className="check">
                <input type="checkbox" checked={plain} onChange={(e) => setPlain(e.target.checked)} />
                <span>Only cast it: roll nothing</span>
              </label>
            )}
            {spell.effect && !divine && !spell.lent && (
              <label className="check">
                <input type="checkbox" checked={again && !plain} onChange={(e) => setAgain(e.target.checked)} disabled={plain} />
                <span>
                  {steers ? "It is already cast: move it" : going ? "It is already cast: strike with it" : "It is already cast: only roll it again"}
                  {going && <span className="field-hint">{goesWords(going)}</span>}
                  {steers && <span className="field-hint">A {steersBonus(spell!.name) ? "Bonus Action" : "Magic action"}, on a later turn than the one it was cast in. {spellArea(spell!.name)?.rolls ? "It rolls into the space of whoever is ticked first, who makes the saving throw, and the others ticked are beside it." : "It is on whoever is ticked then, and whoever it moves onto makes the saving throw."}</span>}
                </span>
              </label>
            )}
            {spell.moves && caster.holding === spell.name && (
              <label className="check">
                <input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} data-cast-move />
                <span>
                  It is already cast: put it on a new creature
                  <span className="field-hint">Once the creature it is on has dropped to 0 Hit Points.</span>
                </span>
              </label>
            )}
            {gift && (
              <label className="check">
                <input type="checkbox" checked={gifted} onChange={(e) => setGifted(e.target.checked)} data-cast-gift />
                <span>
                  {gift.name}
                  <span className="field-hint">{gift.says}</span>
                </span>
              </label>
            )}
            {mayOver && (
              <label className="check">
                <input type="checkbox" checked={over} onChange={(e) => setOver(e.target.checked)} data-cast-overchannel />
                <span>
                  Overchannel
                  <span className="field-hint">
                    Every damage die counts as its highest number.{" "}
                    {(caster.overchannel ?? 0) === 0
                      ? "The first time since a Long Rest costs them nothing."
                      : `Used ${caster.overchannel === 1 ? "once" : `${caster.overchannel} times`} since a Long Rest: it costs them ${(caster.overchannel ?? 0) + 1}d12 Necrotic damage for each level of the slot.`}
                  </span>
                </span>
              </label>
            )}
          </div>
        </>
      )}
      {effect && !effect.sure && because && edge !== "none" && <p className="fine">{leaning(edge === "advantage" ? "Advantage, as asked." : "Disadvantage, as asked.", because)}</p>}
      {!spell ? null : barred ? (
        <p className="check-plan" data-cast-barred>
          <b>{barred}</b>
        </p>
      ) : (
        <p className="check-plan" data-cast-plan>
          {will ? <b>{will} </b> : strike?.dice ? <b>The app rolls its damage for the one who was hit. </b> : <b>The app casts it and rolls nothing. </b>}
          <span className="fine">
            {will
              ? "Anything else the spell does is in its own words, which the narrator is given."
              : strike?.dice && !later
                ? "Anything else the spell does is in its own words, which the narrator is given."
                : later && !plain && savedAtStart(spell.name)
                  ? <span data-cast-at-start>{SAVED_AT_START}</span>
                : later && !plain && savedAtEnd(spell.name)
                  ? <span data-cast-at-end>{SAVED_AT_END}</span>
                : waits && !plain
                ? WAITS_KEEPS
                : later && !plain && isBead(spell.name)
                ? "Nothing is rolled as it is cast: the saving throws and the damage come when the bead explodes."
                : later && !plain
                ? `Its saving throw comes ${spell.effect?.when === "end" ? "when the spell ends" : "later, in the moment the spell names"}: tick "It is already cast" then. What the spell does is in its own words, which the narrator is given.`
                : spell.ends && !plain && !again
                  ? <span data-cast-ends>{spell.ends}</span>
                  : "What the spell does is in its own words, which the narrator is given. Deal any damage from Hit Points."}{" "}
          </span>
          {will && spell.ends && !plain && !again && (
            <span className="fine" data-cast-ends>
              {spell.ends}{" "}
            </span>
          )}
          {spell.asks && !again && (
            <span className="fine" data-cast-asks>
              It takes: {spell.asks}.{" "}
            </span>
          )}
          {spell.keeps && !plain && (
            <span className="fine" data-cast-keeps>
              {spell.held ? "" : "In a fight the app keeps what it leaves and ends it by itself. "}
              {spell.keeps}{" "}
            </span>
          )}
          {spell.sees && (
            <span className="fine" data-cast-sees>
              {SEEN_KEEPS}{" "}
            </span>
          )}
          {kindRule(spell.name) && (
            <span className="fine" data-cast-kind>
              {kindKeeps(kindRule(spell.name)!)}{" "}
            </span>
          )}
          {strike && (
            <span className="fine" data-cast-strike>
              {onHitKeeps(strike, { level: spell.level, slot: slotLevel })}{" "}
            </span>
          )}
          {spell.concentration && !again && !(spell.freeFrom > 0 && slotLevel >= spell.freeFrom) && (
            <span className="fine">
              It needs Concentration{caster.holding && caster.holding !== spell.name ? `, so ${caster.holding} ends` : ""}.{" "}
            </span>
          )}
        </p>
      )}
      <div className={cx("roll-now", alone && "roll-now-still")}>
        <div className="roll-now-what">
          {spell && (
            <p data-cast-now>
              {caster.name}: <b>{spell.name}</b>
              {aimed.length > 0 && `, at ${aimed.map((t) => people.find((p) => p.personId === t)?.name).join(", ")}`}
            </p>
          )}
          {spell && barred && <p className="muted" data-cast-why>It cannot be cast: {barred}</p>}
        </div>
        <div className="row">
        <Button look="primary" type="submit" disabled={working || reading === "asking" || !ready}>
          {moving || (steers && again && !plain) ? "Move it" : again && !plain ? (going ? going.card : "Roll it again") : "Cast it"}
        </Button>
        {caster.holding && (
          <Button
            disabled={working}
            onClick={() => {
              setWorking(true);
              void onCast({ personId: caster.personId, spell: "", stop: true }).then(() => setWorking(false));
            }}
          >
            Stop concentrating
          </Button>
        )}
        {(caster.ends ?? []).map((name) => (
          <Button
            key={name}
            disabled={working}
            title={`${caster.name} can end it before its time, for nothing`}
            onClick={() => {
              setWorking(true);
              void onCast({ personId: caster.personId, spell: "", dismiss: name }).then(() => setWorking(false));
            }}
            data-spell-end={name}
          >
            End {name}
          </Button>
        ))}
          {alone && <Button onClick={onClose}>Close</Button>}
        </div>
      </div>
    </form>
  );
}

// ---- in the story --------------------------------------------------------------------

/** The line a casting left in the story: the words the narrator read, and the numbers for the player. */
export function CastLine({ roll, text }: { roll: DiceRoll; text: string }) {
  const c = roll.cast;
  if (!c) {
    return (
      <>
        {text}
        <HeldNote roll={roll} />
      </>
    );
  }
  const numbers: string[] = [castCost(c)];
  if (c.rolled.length > 0) numbers.push(`${c.results.some((r) => r.book?.type === "heal") ? "Healing" : "Damage, rolled once"}: ${damageNumbers(c.rolled)}.`);
  for (const r of c.results) {
    if ((r.attack?.hit || r.sure || r.strike) && r.damage.length > 0) numbers.push(`Damage to ${r.target}: ${damageNumbers(r.damage)}.`);
    if (r.book && r.stood) numbers.push(`${eventNumbers(r.book, r.stood)}.`);
    if (r.held && r.held.dice.length > 0) numbers.push(heldNumbers(r.held));
  }
  // What the casting did to the caster themselves: a Life Cleric's Blessed Healer, the price of an Evoker's Overchannel.
  if (roll.book && roll.stood) numbers.push(`${eventNumbers(roll.book, roll.stood)}.`);
  if (roll.held && roll.held.dice.length > 0) numbers.push(heldNumbers(roll.held));
  const because = [
    ...c.results.flatMap((r) => [...(r.attack?.because ?? []), ...(r.save?.because ?? []), ...(r.more ? [r.more] : [])].map((line) => `${r.target}: ${line}`)),
    ...(c.own ?? []),
    ...(roll.book?.type === "damage" ? roll.book.because : []),
    // What the casting left on people, which the fight's turns end, and what a saving throw made again took off.
    ...new Set((roll.gives ?? []).map(givenWords)),
    // What the spell itself held, and not a condition it ended or a duplicate it destroyed: those have their own words.
    ...(roll.lifts ?? []).filter((x) => x.source === c.spell).map((x) => `${c.spell} has ended on ${c.results.find((r) => r.targetId === x.personId)?.target ?? "them"}.`),
  ];
  // Every target the dice settled something for, or the spell left something on, has a line of their own.
  const leftOn = (personId: number): string => [...new Set((roll.gives ?? []).filter((g) => g.personId === personId && g.what !== "hp-max").map(givenShort))].join(", ");
  // A Hit Point maximum raised is said with the Hit Points that came with it; where none came, they had as much already.
  const noMore = (personId: number, book?: BookEvent): string => ((roll.gives ?? []).some((g) => g.personId === personId && g.what === "hp-max") && !(book?.type === "heal" && book.raised) ? `no more than they have from ${c.spell} already` : "");
  const freed = (personId: number): string => ((roll.lifts ?? []).some((x) => x.personId === personId && x.source === c.spell) ? `free of ${c.spell}` : "");
  const settled = c.results.map((r) => ({ r, words: [castResultWords(r), noMore(r.targetId, r.book), leftOn(r.targetId) && `now ${leftOn(r.targetId)}`, freed(r.targetId)].filter((t) => t !== "").join(", ") }));
  const listed = settled.some((x) => x.words !== "");
  // A spell that is its caster's own (Shield, Blur) names nobody, and still leaves something on them.
  const own = c.results.some((r) => r.targetId === c.personId) ? "" : leftOn(c.personId) && `now ${leftOn(c.personId)}`;
  const ownMore = c.results.length > 0 ? "" : noMore(c.personId, roll.book);
  const above = (c.how === "slot" || c.how === "pact") && c.slot > c.level ? ` with a level ${c.slot} slot` : "";
  const head = castHead(listed ? { ...c, results: [] } : c).replace(/^Spell\. /, "").replace(/\.$/, `${above}.`);
  const holds = castHolds(c);
  return (
    <Told
      dice={
        <>
          {text}
          <span className="book-numbers"> {numbers.join(" ")}</span>
          {because.length > 0 && <span className="book-because"> {because.join(" ")}</span>}
        </>
      }
    >
      <b>{c.who}</b>
      {head.slice(c.who.length)}
      {listed && (
        <ul className="told-each">
          {settled.map(({ r, words }, i) => (
            // Several rays at one creature are a line each.
            <li key={i}>
              <b>{r.target}</b>: {words || "nothing for the app to settle"}.{r.held && ` ${heldLine(r.held)}`}
            </li>
          ))}
        </ul>
      )}
      {c.glanced && <p data-cast-glanced>{glancedSays(c)}</p>}
      {roll.book && roll.stood && <p>{`${c.who}: ${didWords(roll.book)}, ${afterWords(roll.stood)}.${roll.held ? ` ${heldLine(roll.held)}` : ""}`}</p>}
      {(own || ownMore) && <p data-cast-own>{`${c.who}: ${own || ownMore}.`}</p>}
      {(c.off ?? []).map((says) => (
        <p key={says} data-cast-off>
          {says}
        </p>
      ))}
      {holds && <p>{holds}</p>}
      {c.meta && c.meta.length > 0 && <p data-metamagic-done>{metaShort(c.meta)}</p>}
      {roll.inspired && <p>{againWords(roll.inspired)}</p>}
      {roll.mended && <p data-mended>{mendWords(roll.mended)}</p>}
    </Told>
  );
}

// ---- the spellcasting on a sheet -----------------------------------------------------

/**
 * The spellcasting part of a sheet: the ability they cast with, their spell
 * slots, and their spells. `null` is a sheet of someone who casts nothing.
 * `cls` is the name of the class the sheet was made as, when it has one: the
 * page spells are chosen on opens at that class's own list.
 */
export function SheetCasting({
  casting,
  cls,
  theirs,
  hold,
  up = false,
  also = [],
  onChange,
}: {
  casting: Casting | null;
  cls?: string;
  /** Of somebody with more than one class: each that casts, and the highest spell level it prepares by itself. */
  theirs?: readonly { key: ClassKey; name: string; top: number }[];
  /** What of the spells they chose may be taken off now (src/shared/rulebook-spell-swap.ts). Left out: nothing is held. */
  hold?: SpellHold | undefined;
  /** The boxes hold a level higher than the saved sheet: what a new level lets change counts. */
  up?: boolean;
  /** The same of each class beside the first, by its name. */
  also?: readonly { name: string; hold: SpellHold; up: boolean }[];
  onChange: (next: Casting | null) => void;
}) {
  const [all, setAll] = useState<SpellEntry[] | null>(null);
  // The page the spells are chosen on: every spell of the book as a list, over the sheet.
  const [choosing, setChoosing] = useState(false);
  // The spell picked to go into a Wizard's spellbook.
  const [adding, setAdding] = useState("");

  useEffect(() => {
    if (!casting || all) return;
    let gone = false;
    api
      .rulebookEntries("spell")
      .then((list) => {
        if (!gone) setAll(list as SpellEntry[]);
      })
      .catch(() => {
        if (!gone) setAll([]);
      });
    return () => {
      gone = true;
    };
  }, [casting, all]);

  if (!casting) {
    return (
      <div className="sheet-casting" role="group" aria-label="Spellcasting" data-sheet-casting>
        <span className="field-label">Spellcasting</span>
        <span className="field-hint">They cast no spells.</span>
        <div className="row">
          <Button small onClick={() => onChange({ ability: "int", level: 1, slots: Array.from({ length: SLOT_LEVELS }, () => 0), pact: null, dc: null, attack: null, spells: [] })}>
            They cast spells
          </Button>
        </div>
      </div>
    );
  }

  const set = (part: Partial<Casting>): void => onChange({ ...casting, ...part });
  const phase = up ? "rising" : "now";
  /** A spell saved on the sheet that the book does not let them take off now. */
  const names = casting.spells.map((s) => s.name);
  const stays = (name: string): boolean => !canTakeOffSpell(hold, phase, names, name) || also.some((a) => !canTakeOffSpell(a.hold, a.up ? "rising" : "now", names, name));
  const levelOf = (spellName: string): number | undefined => all?.find((e) => e.name.toLowerCase() === spellName.toLowerCase())?.level;
  const sorted = [...casting.spells].sort((a, b) => (levelOf(a.name) ?? 0) - (levelOf(b.name) ?? 0) || a.name.localeCompare(b.name));
  // A Wizard's spellbook: shown for a Wizard, and for any sheet that keeps one.
  const wizard = (cls ?? "").trim().toLowerCase() === "wizard" || !!theirs?.some((c) => c.key === "wizard");
  // A sheet from before the app kept a spellbook: the book starts as the spells they prepared, as it does in the steps.
  const book =
    casting.spellbook ?? (wizard ? casting.spells.filter((s) => (!theirs || s.of?.includes("wizard")) && s.per === 0 && !s.free && (levelOf(s.name) ?? 0) >= 1).map((s) => s.name) : []);
  const inBook = [...book].sort((a, b) => (levelOf(a) ?? 0) - (levelOf(b) ?? 0) || a.localeCompare(b));
  const isPrepared = (name: string): boolean => casting.spells.some((s) => s.name.toLowerCase() === name.toLowerCase());
  const toCopy = (all ?? []).filter((e) => e.level >= 1 && e.classes.includes("Wizard") && !book.some((b) => b.toLowerCase() === e.name.toLowerCase())).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  return (
    <div className="sheet-casting" role="group" aria-label="Spellcasting" data-sheet-casting>
      <span className="field-label">Spellcasting</span>
      <span className="field-hint">
        The spell save DC is 8 plus the modifier of this ability plus the Proficiency Bonus, and a spell attack adds the same two. Spell slots come back with a Long Rest.
      </span>
      <div className="form-two">
        <Field label="Spellcasting ability">
          <select value={casting.ability} onChange={(e) => set({ ability: e.target.value as Ability })}>
            {ABILITIES.map((a) => (
              <option key={a} value={a}>
                {ABILITY_NAME[a]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Level as a caster" hint="A cantrip's damage grows at levels 5, 11 and 17.">
          <NumberInput value={casting.level} min={1} max={CASTER_LEVEL_MAX} onChange={(level) => set({ level })} />
        </Field>
      </div>
      <div className="sheet-slots" role="group" aria-label="Spell slots">
        <span className="field-label">Spell slots, by level</span>
        <div className="row">
          {casting.slots.map((n, i) => (
            <label key={i} className="sheet-slot">
              <span className="fine">{i + 1}</span>
              <NumberInput aria-label={`Level ${i + 1} spell slots`} value={n} min={0} max={SLOTS_MOST} onChange={(count) => set({ slots: casting.slots.map((x, at) => (at === i ? count : x)) })} />
            </label>
          ))}
        </div>
      </div>
      <div className="form-two">
        <Field label="Pact Magic slots" hint="A Warlock's: all of one level, back with a Short Rest. 0 for none.">
          <NumberInput value={casting.pact?.count ?? 0} min={0} max={SLOTS_MOST} onChange={(count) => set({ pact: count > 0 ? { count, level: casting.pact?.level ?? 1 } : null })} />
        </Field>
        <Field label="Their level">
          <NumberInput value={casting.pact?.level ?? 1} min={1} max={SLOT_LEVELS} disabled={!casting.pact} onChange={(level) => casting.pact && set({ pact: { count: casting.pact.count, level } })} />
        </Field>
      </div>
      {(casting.dc !== null || casting.attack !== null) && (
        <p className="fine" data-casting-printed>
          Taken from a stat block as printed:{casting.dc !== null ? ` spell save DC ${casting.dc}` : ""}
          {casting.dc !== null && casting.attack !== null ? "," : ""}
          {casting.attack !== null ? ` ${signed(casting.attack)} to hit with a spell` : ""}. These stand in place of the sums.{" "}
          <Button small look="quiet" onClick={() => set({ dc: null, attack: null })}>
            Work them out instead
          </Button>
        </p>
      )}
      <ul className="sheet-spells" aria-label="Spells">
        {sorted.map((s) => (
          <li key={s.name} className="sheet-spell" data-spell={s.name}>
            <span>
              <b>{s.name}</b>{" "}
              <span className="fine">
                {levelOf(s.name) === 0 ? "Cantrip" : levelOf(s.name) !== undefined ? `Level ${levelOf(s.name)}` : ""}
                {s.coven ? `. ${COVEN_SHEET}` : s.quick ? `. ${quickSays(casting, s)}${s.asLevel ? `, as a level ${s.asLevel} spell` : ""}` : levelOf(s.name) !== 0 ? `. ${perName(s.per)}${s.asLevel ? `, as a level ${s.asLevel} spell` : ""}${s.free ? `, and ${s.free === 1 ? "once" : `${s.free} times`} before a Long Rest without one` : ""}` : ""}.
              </span>
            </span>
            <Button
              small
              look="quiet"
              aria-label={`Take ${s.name} off the sheet`}
              disabled={s.per === 0 && !s.free && stays(s.name)}
              title={s.per === 0 && !s.free && stays(s.name) ? "Saved on their sheet, and it cannot be taken off now." : undefined}
              onClick={() => set({ spells: casting.spells.filter((x) => x.name !== s.name) })}
            >
              Take off
            </Button>
          </li>
        ))}
        {sorted.length === 0 && <li className="muted">No spells yet.</li>}
      </ul>
      {also.map((a) => {
        const says = a.up ? a.hold.saysRising : a.hold.says;
        return (
          says && (
            <span key={a.name} className="field-hint" data-spell-hold-of={a.name}>
              As {/^[AEIOU]/.test(a.name) ? "an" : "a"} {a.name}: {says}
            </span>
          )
        );
      })}
      {hold && (up ? hold.saysRising : hold.says) && (
        <span className="field-hint" data-spell-hold>
          {up ? hold.saysRising : hold.says} One not saved yet can still be taken off.
        </span>
      )}
      <span className="field-hint" data-spell-choose-hint>
        "Choose spells" opens every spell of the rule book on a page of its own: by spell level, each with what it does. One too high for them is
        shown there and cannot be chosen.
      </span>
      <div className="row">
        <Button small onClick={() => setChoosing(true)} aria-haspopup="dialog" data-spell-choose>
          Choose spells
        </Button>
        <Button small look="quiet" onClick={() => onChange(null)}>
          They cast no spells
        </Button>
      </div>
      {(wizard || book.length > 0) && (
        <div className="sheet-book" role="group" aria-label="Spellbook" data-sheet-spellbook>
          <span className="field-label">Spellbook</span>
          <span className="field-hint">
            A Wizard's book holds their spells of level 1 and higher, and they prepare spells from it. One that is in the book and not prepared can
            still be cast as a Ritual when it has the Ritual tag. A spell copied in from a scroll or another book in the story is added here.
          </span>
          <ul className="sheet-spells" aria-label="Spells in the spellbook">
            {inBook.map((name) => (
              <li key={name} className="sheet-spell" data-book-spell={name}>
                <span>
                  <b>{name}</b>{" "}
                  <span className="fine">
                    {levelOf(name) !== undefined ? `Level ${levelOf(name)}. ` : ""}
                    {isPrepared(name) ? "Prepared." : "In the book, not prepared."}
                  </span>
                </span>
                <span className="row">
                  {!isPrepared(name) && (
                    <Button small look="quiet" aria-label={`Prepare ${name}`} onClick={() => set({ spells: [...casting.spells, { name, per: 0, asLevel: 0, ...(theirs ? { of: ["wizard" as const] } : {}) }] })}>
                      Prepare
                    </Button>
                  )}
                  <Button
                    small
                    look="quiet"
                    aria-label={`Take ${name} out of the spellbook`}
                    disabled={isPrepared(name) && stays(name)}
                    title={isPrepared(name) && stays(name) ? "Prepared on their saved sheet, and it cannot be taken off now." : undefined}
                    // A Wizard prepares from the book: what leaves it is no longer prepared.
                    onClick={() => set({ spellbook: book.filter((x) => x !== name), spells: casting.spells.filter((s) => s.name.toLowerCase() !== name.toLowerCase() || s.per !== 0 || !!s.free) })}
                  >
                    Take out
                  </Button>
                </span>
              </li>
            ))}
            {inBook.length === 0 && <li className="muted">Nothing in the book yet.</li>}
          </ul>
          <div className="row">
            <select aria-label="A spell to add to the spellbook" value={adding} onChange={(e) => setAdding(e.target.value)}>
              <option value="">A Wizard spell to add...</option>
              {toCopy.map((e) => (
                <option key={e.id} value={e.name}>
                  {e.name} (level {e.level})
                </option>
              ))}
            </select>
            <Button
              small
              disabled={!adding}
              onClick={() => {
                set({ spellbook: [...book, adding] });
                setAdding("");
              }}
              data-book-add
            >
              Add to the spellbook
            </Button>
          </div>
        </div>
      )}
      {choosing && <SpellChooser casting={casting} cls={cls} theirs={theirs} stays={stays} onChange={onChange} onClose={() => setChoosing(false)} />}
    </div>
  );
}
