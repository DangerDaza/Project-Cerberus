// Playing by the rule book, the Full way: the features of a class. The screen
// over the story that shows what someone has left of each and uses one,
// and the line a use leaves in the story. The app counts and rolls; this only
// asks for it, and says what pressing will do beforehand.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { countWords, type ActionView, type Ask, type UseRequest, type UsesView } from "../../shared/rulebook-classes.ts";
import { CARRIED } from "../../shared/rulebook-carried.ts";
import { eventNumbers } from "../../shared/rulebook-full.ts";
import { heldWords } from "../../shared/rulebook-mend.ts";
import { fillFeature, fillSlots, fillTarget } from "../../shared/rulebook-openings.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import { heldNumbers } from "../../shared/rulebook-spells.ts";
import { withoutDice } from "../../shared/rulebook-short.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { Told } from "./Told.tsx";
import { cx } from "../lib.ts";
import { Button, Field } from "../ui.tsx";
import { Pick } from "./Filled.tsx";

interface Answers {
  target: string;
  targets: number[];
  amount: string;
  share: Record<number, string>;
  choice: string;
  other: string;
  slots: number[];
  text: string;
}

type Named = { personId: number; name: string };

/** Everybody one of these questions can be answered with, beside the one who uses it. */
const othersFor = (ask: Extract<Ask, { kind: "target" }>, scene: readonly Named[], whoId: number): Named[] =>
  ask.others ? scene.filter((p) => p.personId !== whoId && (!ask.only || ask.only.includes(p.personId))) : [];

const startOf = (a: ActionView, scene: readonly Named[], whoId: number, line: string): Answers => {
  const amount = a.asks.find((x) => x.kind === "amount");
  const choice = a.asks.find((x) => x.kind === "choice");
  const other = a.asks.find((x) => x.kind === "other");
  const target = a.asks.find((x) => x.kind === "target");
  const targets = a.asks.find((x) => x.kind === "targets");
  const slots = a.asks.find((x) => x.kind === "slots");
  const named = target?.kind === "target" ? (target.first ?? fillTarget(othersFor(target, scene, whoId), line, target.self)) : undefined;
  const only = targets?.kind === "targets" ? targets.only : undefined;
  const all = targets ? fillTarget(scene.filter((p) => p.personId !== whoId && (!only || only.includes(p.personId))), line, true) : undefined;
  return {
    // Who the app already knows it is about (the one just hit) is where the form starts, else whoever the line names.
    target: named !== undefined ? String(named) : "",
    targets: all !== undefined ? [all] : [],
    amount: amount?.kind === "amount" ? String(amount.start) : "",
    share: {},
    choice: choice?.kind === "choice" ? (choice.options[0]?.id ?? "") : "",
    other: other?.kind === "other" ? (other.options[0]?.id ?? "") : "",
    slots: slots?.kind === "slots" ? fillSlots(slots) : [],
    text: "",
  };
};

const number = (v: string): number => Math.floor(Number(v)) || 0;

/** What someone's class lets them do. Over the story it opens on the feature the line names, and is gone once one is used. */
export function FeaturesForm({
  book,
  over,
  only,
  onUse,
  onLay,
  onClose,
}: {
  book: RulebookPlay;
  /** Set on the screen over the story, which has a way out of its own. */
  over?: { line: string };
  /** On the fight's screen the two have a button each: what somebody's class gives them, or what they carry. */
  only?: "own" | "carried";
  onUse: (input: UseRequest) => Promise<boolean>;
  /** On the map of a fight: something is to be laid on it, and where is pointed at there. */
  onLay?: (personId: number, a: ActionView) => void;
  onClose: () => void;
}) {
  const line = over?.line ?? "";
  const carried = only === "carried";
  const people = (book.uses ?? [])
    .map((u) => (only ? { ...u, actions: u.actions.filter((a) => (a.feature === CARRIED) === carried) } : u))
    .filter((u) => !carried || u.actions.length > 0);
  const [whoId, setWhoId] = useState<number>((people.find((p) => p.personId === book.fight?.turn) ?? people.find((p) => p.own) ?? people[0])?.personId ?? 0);
  const who: UsesView | undefined = people.find((p) => p.personId === whoId) ?? people[0];
  const [open, setOpen] = useState(() => (over ? fillFeature(who, line) : ""));
  const [answers, setAnswers] = useState<Answers | null>(null);
  const [working, setWorking] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const alone = !over;
  useEffect(() => {
    // The screen over the story sees to both itself.
    if (!alone) return;
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, alone]);

  const scene = (book.standing ?? []).map((s) => ({ personId: s.personId, name: s.name }));
  const action = who?.actions.find((a) => a.id === open);
  const now = answers ?? (action && who ? startOf(action, scene, who.personId, line) : null);

  const pick = (a: ActionView): void => {
    // Over the story it may be open already: a press on it is a yes to it, not a no.
    if (!alone && open === a.id) return;
    setOpen(open === a.id ? "" : a.id);
    setAnswers(null);
  };

  /** What is still to be said before it can be used, or nothing. */
  const missing = (a: ActionView, v: Answers): string => {
    for (const ask of a.asks) {
      if (ask.kind === "target" && v.target === "" && !ask.self) return "Say who.";
      if (ask.kind === "targets" && v.targets.length === 0) return ask.only?.length === 0 ? (ask.none ?? "Nobody here can be chosen.") : "Tick at least one person.";
      if (ask.kind === "amount" && !(number(v.amount) >= ask.min && number(v.amount) <= ask.max)) return `A number from ${ask.min} to ${ask.max}.`;
      if (ask.kind === "share") {
        const sum = Object.values(v.share).reduce((n, x) => n + Math.max(0, number(x)), 0);
        if (sum < 1) return "Give at least one person some.";
        if (sum > ask.total) return `That is ${sum}, and there are ${ask.total} to give.`;
      }
      if (ask.kind === "choice" && v.choice === "") return ask.options.length === 0 ? "There is nothing to choose from now." : "Choose one.";
      if (ask.kind === "other" && v.other === "") return ask.options.length === 0 ? "There is nothing to choose from now." : "Choose one.";
      if (ask.kind === "slots") {
        const sum = v.slots.reduce((n, x) => n + x, 0);
        if (sum < 1) return "Tick at least one spell slot.";
        if (sum > ask.budget) return `Those are ${sum} levels of spell slots, and ${ask.budget} can come back.`;
      }
      if (ask.kind === "text" && v.text.trim() === "") return "Say which.";
    }
    return "";
  };

  const use = (a: ActionView, v: Answers): void => {
    if (!who || working || a.why !== "" || missing(a, v) !== "") return;
    const input: UseRequest = { personId: who.personId, action: a.id };
    for (const ask of a.asks) {
      if (ask.kind === "target") input.target = v.target === "" ? who.personId : Number(v.target);
      if (ask.kind === "targets") input.targets = v.targets;
      if (ask.kind === "amount") input.amount = number(v.amount);
      if (ask.kind === "share") input.share = Object.entries(v.share).map(([id, x]) => ({ personId: Number(id), amount: Math.max(0, number(x)) })).filter((x) => x.amount > 0);
      if (ask.kind === "choice") input.choice = v.choice;
      if (ask.kind === "other") input.other = v.other;
      if (ask.kind === "slots") input.slots = v.slots;
      if (ask.kind === "text") input.text = v.text.trim();
    }
    setWorking(true);
    void onUse(input).then((ok) => {
      // What came of a thing that was used is in the fight's own lines, which stand where this does.
      if (ok && (over || carried)) return onClose();
      setWorking(false);
      if (ok) {
        setOpen("");
        setAnswers(null);
      }
    });
  };

  const askBox = (ask: Ask, v: Answers, i: number) => {
    const set = (patch: Partial<Answers>): void => setAnswers({ ...v, ...patch });
    if (ask.kind === "target") {
      // Left as it is, it is the one who uses it, where that is allowed.
      const options = othersFor(ask, scene, who?.personId ?? 0);
      return (
        <Field label={ask.label} key={i}>
          <select value={v.target} onChange={(e) => set({ target: e.target.value })} data-use-target>
            <option value="">{ask.self ? who?.name : "Choose"}</option>
            {options.map((p) => (
              <option key={p.personId} value={p.personId}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      );
    }
    if (ask.kind === "targets") {
      return (
        <div className="use-ticks" role="group" aria-label={ask.label} key={i}>
          <span className="field-label">{ask.label}</span>
          {scene
            .filter((p) => (ask.self || p.personId !== who?.personId) && (!ask.only || ask.only.includes(p.personId)))
            .map((p) => (
              <label className="check" key={p.personId}>
                <input type="checkbox" checked={v.targets.includes(p.personId)} disabled={ask.most !== undefined && v.targets.length >= ask.most && !v.targets.includes(p.personId)} onChange={(e) => set({ targets: e.target.checked ? [...v.targets, p.personId] : v.targets.filter((id) => id !== p.personId) })} />
                <span>{p.name}</span>
              </label>
            ))}
        </div>
      );
    }
    if (ask.kind === "amount") {
      return (
        <Field label={ask.label} key={i}>
          <input type="number" className="use-number" value={v.amount} min={ask.min} max={ask.max} step={1} onChange={(e) => set({ amount: e.target.value })} data-use-amount />
        </Field>
      );
    }
    if (ask.kind === "share") {
      return (
        <div className="use-ticks" role="group" aria-label={ask.label} key={i}>
          <span className="field-label">
            {ask.label} ({ask.total} to give)
          </span>
          {scene.filter((p) => !ask.only || ask.only.includes(p.personId)).map((p) => (
            <label className="use-share" key={p.personId}>
              <span>{p.name}</span>
              <input type="number" className="use-number" value={v.share[p.personId] ?? ""} min={0} max={ask.total} step={1} aria-label={`${ask.label}: ${p.name}`} onChange={(e) => set({ share: { ...v.share, [p.personId]: e.target.value } })} />
            </label>
          ))}
        </div>
      );
    }
    if (ask.kind === "choice") {
      return (
        <Field label={ask.label} key={i}>
          <select value={v.choice} onChange={(e) => set({ choice: e.target.value })} data-use-choice>
            {ask.options.length === 0 && <option value="">Nothing to choose from</option>}
            {ask.options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </Field>
      );
    }
    if (ask.kind === "other") {
      return (
        <Field label={ask.label} key={i}>
          <select value={v.other} onChange={(e) => set({ other: e.target.value })} data-use-other>
            {ask.options.length === 0 && <option value="">Nothing to choose from</option>}
            {ask.options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </Field>
      );
    }
    if (ask.kind === "place") {
      return (
        <p className="fine" key={i} data-use-place>
          {onLay ? "The map asks where it goes." : "It goes as near to an enemy as it can. The fight's own screen lets you point at the place."}
        </p>
      );
    }
    if (ask.kind === "slots") {
      // One tick box for each spent slot, so two of one level can come back.
      const boxes = ask.levels.flatMap((l) => Array.from({ length: l.spent }, (_, n) => ({ level: l.level, n })));
      const ticked = (level: number, n: number): boolean => v.slots.filter((x) => x === level).length > n;
      return (
        <div className="use-ticks" role="group" aria-label={ask.label} key={i}>
          <span className="field-label">
            {ask.label} (up to {ask.budget} levels in all)
          </span>
          {boxes.length === 0 && <span className="fine">No spell slot of theirs is spent.</span>}
          {boxes.map((b) => (
            <label className="check" key={`${b.level}-${b.n}`}>
              <input
                type="checkbox"
                checked={ticked(b.level, b.n)}
                onChange={(e) => {
                  const others = v.slots.filter((x) => x !== b.level);
                  const count = v.slots.filter((x) => x === b.level).length + (e.target.checked ? 1 : -1);
                  set({ slots: [...others, ...Array.from({ length: Math.max(0, count) }, () => b.level)] });
                }}
              />
              <span>A level {b.level} slot</span>
            </label>
          ))}
        </div>
      );
    }
    return (
      <Field label={ask.label} key={i}>
        <input type="text" value={v.text} maxLength={60} onChange={(e) => set({ text: e.target.value })} data-use-text />
      </Field>
    );
  };

  const shell = cx("form use-form", alone && "popover");
  if (!who) {
    return (
      <div ref={ref} className={shell} role="group" aria-label="Class features">
        <p className="fine">Nobody in this scene has a class on their sheet. Give your character a class on their own page, under Characters.</p>
        {alone && (
          <div className="row">
            <Button onClick={onClose}>Close</Button>
          </div>
        )}
      </div>
    );
  }

  /** What is laid on a map goes there first, to be pointed at. */
  const lays = (a: ActionView): boolean => !!onLay && a.asks.some((x) => x.kind === "place");
  const useButton = (a: ActionView, v: Answers): ReactNode => lays(a) ? (
    <Button look="primary" onClick={() => onLay!(who.personId, a)} disabled={working} data-use-go>
      Choose where
    </Button>
  ) : (
    <Button look="primary" onClick={() => use(a, v)} disabled={working || missing(a, v) !== ""} data-use-go>
      Use {a.name}
    </Button>
  );
  const goButton = (a: ActionView, v: Answers, lacks: string): ReactNode => (
    <div className="row">
      {useButton(a, v)}
      {lacks !== "" && <span className="fine">{lacks}</span>}
    </div>
  );
  // Over the story what can be used now comes first, and what cannot after it.
  const listed = alone ? who.actions : [...who.actions].sort((a, b) => Number(a.why !== "") - Number(b.why !== ""));

  const left = (
    <>
      {who.counted.length > 0 && (
        <p className="field-label use-head" data-use-head="left">
          What is left: counted by the app, and nothing here is pressed.
        </p>
      )}
      {who.counted.length > 0 && (
        <ul className="use-counted" aria-label="What is left">
          {who.counted.map((c) => (
            <li key={c.id} data-counted={c.id}>
              <span>{c.name}</span>
              <b>
                {c.left} of {countWords(c, c.max)}
              </b>
              <span className="fine">{c.back}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
  const can = (
    <>
      {who.actions.length > 0 && (
        <p className="field-label use-head" data-use-head="use">
          {carried ? "What they carry" : "What can be used"}: press a name to read what it will do. Nothing happens until you press Use.
        </p>
      )}
      <ul className="use-actions" aria-label={carried ? "What they carry" : "What can be used"}>
        {listed.map((a) => {
          const isOpen = open === a.id;
          const v = isOpen && now ? now : null;
          const lacks = v ? missing(a, v) : "";
          return (
            <li key={a.id} className="use-action" data-action={a.id} data-blocked={a.why !== "" ? "" : undefined}>
              <button type="button" className="use-name" aria-expanded={isOpen} onClick={() => pick(a)}>
                <span>{a.name}</span>
                <span className="fine">{a.why !== "" ? a.why : a.costs}</span>
              </button>
              {isOpen && v && (
                <div className="use-body">
                  <p className="check-plan" data-use-says>
                    {a.says}
                  </p>
                  {a.why === "" && a.asks.map((ask, i) => askBox(ask, v, i))}
                  {a.beyond && (
                    <p className="fine" data-use-beyond>
                      Too far away from there, or out of sight: {a.beyond.join(", ")}.
                    </p>
                  )}
                  {alone && a.why === "" && goButton(a, v, lacks)}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {who.actions.length === 0 && <p className="fine">Nothing of their class is used by pressing a button at this level. What it gives is on their sheet.</p>}
    </>
  );

  return (
    <div ref={ref} className={shell} role="group" aria-label={carried ? "Things carried" : "Class features"} data-uses-of={who.name}>
      {people.length > 1 && (
        <Pick
          label="Whose"
          options={people.map((p) => ({ id: p.personId, name: p.name }))}
          value={who.personId}
          onPick={(id) => {
            setWhoId(id);
            setOpen(over ? fillFeature(people.find((p) => p.personId === id), line) : "");
            setAnswers(null);
          }}
        />
      )}
      <p className="use-title">
        <b>
          {who.name}, {who.title}
        </b>
        {!carried && who.on.length > 0 && <span data-use-on> On now: {who.on.map((o) => (o.note ? `${o.name} (${o.note})` : o.name)).join(", ")}.</span>}
      </p>
      {(carried ? [] : (book.bardic ?? [])).map((d) => (
        <p key={d.personId} className="fine" data-bardic-held={d.who}>
          {d.who} holds a Bardic Inspiration die. {heldWords(d)} The app offers it then.
        </p>
      ))}
      {alone && !carried && left}
      {can}
      {!alone && left}
      {alone ? (
        <div className="row">
          <Button onClick={onClose}>Close</Button>
        </div>
      ) : (
        action &&
        now &&
        action.why === "" && (
          <div className="roll-now">
            <div className="roll-now-what">
              <p data-use-now>
                {who.name}: <b>{action.name}</b>
              </p>
              {missing(action, now) !== "" ? <p className="fine">{missing(action, now)}</p> : action.costs && <p className="fine">Takes {action.costs}.</p>}
            </div>
            {useButton(action, now)}
          </div>
        )
      )}
    </div>
  );
}

/** The line a use left in the story: the words the narrator read, and the numbers for the player. */
export function UseLine({ roll, text }: { roll: DiceRoll; text: string }) {
  const use = roll.use;
  if (!use) return <>{text}</>;
  const numbers: string[] = [];
  for (const r of use.results ?? []) {
    numbers.push(`${r.book.who}: ${eventNumbers(r.book, r.stood)}.`);
    if (r.held && r.held.dice.length > 0) numbers.push(heldNumbers(r.held));
  }
  const because = (use.saves ?? []).flatMap((s) => s.because.map((line) => `${s.target}: ${line}`));
  // The notes say what is left to do as well as what was counted, so they are never folded away.
  const notes = use.notes.length > 0 && <span className="fine book-numbers"> {use.notes.join(" ")}</span>;
  if (numbers.length === 0 && (use.saves ?? []).length === 0) {
    return (
      <>
        {text}
        {notes}
      </>
    );
  }
  return (
    <Told
      dice={
        <>
          {text}
          {numbers.length > 0 && <span className="book-numbers"> {numbers.join(" ")}</span>}
          {because.length > 0 && <span className="book-because"> {because.join(" ")}</span>}
        </>
      }
    >
      {withoutDice(text)}
      {notes}
    </Told>
  );
}
