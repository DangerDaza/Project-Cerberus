// The small pieces every screen is built from. There are no icons, no boxes
// and no colour here: a thing you can do is a word, and a list is its lines.

import { Children, Fragment, cloneElement, isValidElement, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type DetailsHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { askToLeave, useLayers, useUnsavedCheck } from "./leaving.tsx";
import { cx } from "./lib.ts";
import { shownNumber, typedNumber } from "./number.ts";

// ---- buttons -----------------------------------------------------------------

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary: the one main thing. quiet: there if you want it. danger: takes something away. */
  look?: "default" | "primary" | "quiet" | "danger";
  small?: boolean;
}

/** Something you can do, as a word. */
export function Button({ look = "default", small, className, children, type, ...rest }: ButtonProps) {
  return (
    <button type={type ?? "button"} className={cx("btn", `btn-${look}`, small && "btn-small", className)} {...rest}>
      {children}
    </button>
  );
}

/**
 * A button that is one short word where a sentence would be in the way. `label`
 * says in full what it does, to a screen reader and on hover, and has the word in it.
 */
export function WordButton({ word, label, className, ...rest }: { word: string; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={cx("btn", "btn-quiet", "btn-small", className)} aria-label={label} title={label} {...rest}>
      {word}
    </button>
  );
}

// ---- dialogs -----------------------------------------------------------------

/**
 * The words at the foot of a dialog, in the order every dialog says them: the one that finishes the job, then the
 * way out, then anything else. It is decided here, once, so that no dialog has to remember it. The way out is `leave`,
 * which asks first where something would be lost.
 */
function footWords(footer: ReactNode, onClose: () => void, leave: () => void): ReactNode[] {
  const rank = (word: ReactNode): number => {
    if (!isValidElement<{ look?: string; onClick?: unknown }>(word)) return 2;
    return word.props.look === "primary" ? 0 : word.props.onClick === onClose ? 1 : 2;
  };
  return inFoot(footer)
    .sort((a, b) => rank(a) - rank(b))
    .map((word) => (isValidElement<{ onClick?: unknown }>(word) && word.props.onClick === onClose ? cloneElement(word, { onClick: leave }) : word));
}

const inFoot = (footer: ReactNode): ReactNode[] =>
  Children.toArray(isValidElement<{ children?: ReactNode }>(footer) && footer.type === Fragment ? footer.props.children : footer);

/** Whether a dialog's foot has a Save: a main word that is not only the way out. What is in such a dialog can be lost. */
const hasSave = (footer: ReactNode, onClose: () => void): boolean =>
  inFoot(footer).some((word) => isValidElement<{ look?: string; onClick?: unknown }>(word) && word.props.look === "primary" && word.props.onClick !== onClose);

// ---- what was changed in a dialog ------------------------------------------------

/** What can be changed by hand. A box that only looks something up is not one of them. */
const CHANGED_BY_HAND = "input:not([type=search]), textarea, select, button[aria-pressed]";

function heldBy(el: Element): string {
  if (el instanceof HTMLInputElement) return el.type === "checkbox" || el.type === "radio" ? String(el.checked) : el.value;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return el.value;
  return el.getAttribute("aria-pressed") ?? "";
}

/**
 * Watches what is changed by hand in a dialog. What each thing held is noted as it is first touched, so one put back
 * to how it was is not a change, and nothing the app fills in by itself is one either. A dialog that takes another
 * title has become another dialog, such as a form that turns into what came of it, and starts afresh.
 */
function useChangedByHand(dialog: { readonly current: HTMLDialogElement | null }, title: string): () => boolean {
  const first = useRef(new Map<Element, string>());
  useEffect(() => first.current.clear(), [title]);
  useEffect(() => {
    const at = dialog.current;
    if (!at) return;
    const note = (e: Event): void => {
      const el = e.target instanceof Element ? (e.target.closest(CHANGED_BY_HAND) ?? e.target.closest("label")?.querySelector(CHANGED_BY_HAND)) : null;
      // A dialog opened from this one stands inside it, and answers for itself. What is saved as it is ticked can't be lost.
      if (el && el.closest("dialog") === at && !el.closest("[data-saved-at-once]") && !first.current.has(el)) first.current.set(el, heldBy(el));
    };
    const moments = ["focusin", "pointerdown"];
    for (const m of moments) at.addEventListener(m, note, true);
    return () => {
      for (const m of moments) at.removeEventListener(m, note, true);
    };
  }, [dialog]);
  return () => [...first.current].some(([el, was]) => heldBy(el) !== was);
}

/** One thing to do, on a page of its own, over the page it came from. */
export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
  x,
  sheet,
  unsaved,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** Closed with an X that stays in the corner, where the word Close would be. */
  x?: boolean;
  /** A sheet that comes up from the bottom, as tall as what is in it, with the page still in sight above. A press on the page closes it. */
  sheet?: boolean;
  /**
   * Whether closing it would lose something. Left out, it is whatever was changed by hand in a dialog that has a Save.
   * Give it where the dialog knows better: true when something was changed by a press, false when nothing is ever lost.
   */
  unsaved?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const changed = useChangedByHand(ref, title);
  const loses = (): boolean => unsaved ?? (hasSave(footer, onClose) && changed());
  /** The way out for Close, Cancel, Esc and Back. A dialog that has saved closes itself, and is not asked. */
  const leave = (): void => (loses() ? askToLeave(onClose) : onClose());
  useUnsavedCheck(loses);
  useLayers(1, leave);
  const titleId = useId();
  const leaveRef = useRef(leave);
  leaveRef.current = leave;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const onCancel = (e: Event): void => {
      e.preventDefault();
      leaveRef.current();
    };
    dialog.addEventListener("cancel", onCancel);
    return () => {
      dialog.removeEventListener("cancel", onCancel);
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog ref={ref} className={cx("modal", wide && "modal-wide", sheet && "modal-sheet")} aria-labelledby={titleId} onClick={sheet ? (e) => e.target === ref.current && leave() : undefined}>
      <div className="modal-box">
        <header className="modal-head">
          <h2 id={titleId}>{title}</h2>
          {x ? (
            <Button look="quiet" className="btn-x" aria-label="Close" title="Close" onClick={leave}>
              ×
            </Button>
          ) : (
            <Button look="quiet" small onClick={leave}>
              Close
            </Button>
          )}
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footWords(footer, onClose, leave)}</footer>}
      </div>
    </dialog>
  );
}

// ---- folds --------------------------------------------------------------------

/**
 * A part that folds. `startsOpen` is read once, when the fold first appears:
 * after that only a press on its own heading opens or shuts it. Never work out
 * whether a fold stands open from what has been chosen inside it, or it shuts
 * under the hand that ticks the last one.
 */
export function Fold({ startsOpen, children, ...rest }: { startsOpen: boolean } & Omit<DetailsHTMLAttributes<HTMLDetailsElement>, "open">) {
  const [open] = useState(startsOpen);
  return (
    <details {...rest} open={open}>
      {children}
    </details>
  );
}

// ---- form pieces -------------------------------------------------------------

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  /** One input, select or textarea. */
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export interface ToldOption<T extends string | number> {
  id: T;
  name: string;
  /** What picking it does. */
  about?: ReactNode;
  /** Why it cannot be picked. */
  why?: string;
  /** The heading it stands under: options of one heading follow each other. */
  under?: string;
}

/**
 * One choice among a few, with what each does written beside it, so that every
 * one can be read before any is picked. Use it instead of a drop-down wherever
 * the name of an option does not say all of what it does. It never folds,
 * moves or shortens itself when something is picked. Given `onUnpick`, it may
 * stand with nothing picked, and a press on the one picked unpicks it.
 */
export function ToldPick<T extends string | number>({
  label,
  hint,
  options,
  value,
  onPick,
  onUnpick,
  disabled,
  ...data
}: {
  label: string;
  hint?: ReactNode;
  options: readonly ToldOption<T>[];
  /** Null when none is picked. */
  value: T | null;
  onPick: (id: T) => void;
  /** Only where having none picked makes sense. */
  onUnpick?: () => void;
  disabled?: boolean;
  [data: `data-${string}`]: string | undefined;
}) {
  const id = useId();
  return (
    <fieldset className="field told-pick" role="radiogroup" aria-label={label} disabled={disabled} {...data}>
      <legend className="field-label">{label}</legend>
      {hint && <span className="field-hint">{hint}</span>}
      <div className="told-options">
        {options.map((o, i) => (
          <Fragment key={o.id}>
            {o.under && o.under !== options[i - 1]?.under && <span className="field-label told-under">{o.under}</span>}
            <label className="pick told-option" data-told={o.id}>
              <input
                type="radio"
                name={id}
                value={o.id}
                checked={o.id === value}
                disabled={!!o.why}
                onChange={() => onPick(o.id)}
                // A browser says nothing of a press on a radio that is already on, so it is heard here.
                onClick={() => o.id === value && onUnpick?.()}
                onKeyDown={(e) => {
                  if (e.key !== " " || o.id !== value || !onUnpick) return;
                  e.preventDefault();
                  if (!e.repeat) onUnpick();
                }}
                aria-label={o.name}
                aria-describedby={o.about || o.why ? `${id}-${i}` : undefined}
              />
              <span className="pick-name">
                {o.name}
                {(o.about || o.why) && (
                  <span className="field-hint" id={`${id}-${i}`}>
                    {o.why && <b>{o.why} </b>}
                    {o.about}
                  </span>
                )}
              </span>
            </label>
          </Fragment>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * A whole number you can type, for a number the screen always holds. What is
 * typed is kept as typed while it is being typed, so the box can be emptied on
 * the way to another number. Until a real one is typed the number it stood at
 * holds, and leaving the box puts that number back in it.
 */
export function NumberInput({
  value,
  min,
  max,
  onChange,
  onBlur,
  ...rest
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "min" | "max" | "onChange" | "type">) {
  const [text, setText] = useState(String(value));
  // Another number arrived from outside (a limit, a button): show that one.
  useEffect(() => {
    setText((was) => shownNumber(was, value));
  }, [value]);

  return (
    <input
      step={1}
      {...rest}
      type="number"
      min={min}
      max={max}
      value={text}
      onChange={(e) => {
        const typed = typedNumber(e.target.value, min, max);
        setText(typed.text);
        if (typed.value !== null && typed.value !== value) onChange(typed.value);
      }}
      onBlur={(e) => {
        setText(String(value));
        onBlur?.(e);
      }}
    />
  );
}

/** A line telling the player something went wrong, or right. */
export function Notice({
  kind = "error",
  children,
  onDismiss,
}: {
  kind?: "error" | "ok" | "info";
  children: ReactNode;
  onDismiss?: () => void;
}) {
  return (
    <div className={cx("notice", `notice-${kind}`)} role={kind === "error" ? "alert" : "status"}>
      <div className="notice-text">{children}</div>
      {onDismiss && (
        <Button look="quiet" small onClick={onDismiss}>
          Dismiss
        </Button>
      )}
    </div>
  );
}

/** Something is on its way: the same blinking mark that waits where you write. */
export function Spinner({ label }: { label: string }) {
  return (
    <span className="wait" role="status">
      <span className="caret" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function Loading({ what }: { what: string }) {
  return (
    <div className="loading">
      <Spinner label={`Loading ${what}`} />
    </div>
  );
}
