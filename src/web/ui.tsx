// The small pieces every screen is built from. There are no icons, no boxes
// and no colour here: a thing you can do is a word, and a list is its lines.

import { Children, Fragment, isValidElement, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type DetailsHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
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
 * way out, then anything else. It is decided here, once, so that no dialog has to remember it.
 */
function footWords(footer: ReactNode, onClose: () => void): ReactNode[] {
  const inside = isValidElement<{ children?: ReactNode }>(footer) && footer.type === Fragment ? footer.props.children : footer;
  const rank = (word: ReactNode): number => {
    if (!isValidElement<{ look?: string; onClick?: unknown }>(word)) return 2;
    return word.props.look === "primary" ? 0 : word.props.onClick === onClose ? 1 : 2;
  };
  return Children.toArray(inside).sort((a, b) => rank(a) - rank(b));
}

/** One thing to do, on a page of its own, over the page it came from. */
export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const onCancel = (e: Event): void => {
      e.preventDefault();
      onCloseRef.current();
    };
    dialog.addEventListener("cancel", onCancel);
    return () => {
      dialog.removeEventListener("cancel", onCancel);
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog ref={ref} className={cx("modal", wide && "modal-wide")} aria-labelledby={titleId}>
      <div className="modal-box">
        <header className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <Button look="quiet" small onClick={onClose}>
            Close
          </Button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footWords(footer, onClose)}</footer>}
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
