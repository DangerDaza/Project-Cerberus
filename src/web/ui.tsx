// The small pieces every screen is built from.

import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react";
import { cx, hueOf, initialsOf } from "./lib.ts";

// ---- icons -------------------------------------------------------------------

// Drawn for this app from plain shapes, on a 24 by 24 grid.
const ICONS = {
  back: <polyline points="15,5 8,12 15,19" />,
  forward: <polyline points="9,5 16,12 9,19" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  settings: (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
      <circle cx="9" cy="7" r="2" fill="var(--surface)" />
      <circle cx="15" cy="12" r="2" fill="var(--surface)" />
      <circle cx="8" cy="17" r="2" fill="var(--surface)" />
    </>
  ),
  pencil: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
  again: (
    <>
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <polyline points="18.5,2.5 18.5,7 14,7" />
    </>
  ),
  undo: (
    <>
      <polyline points="8,6 4,10 8,14" />
      <path d="M4 10h9a5 5 0 0 1 0 10h-3" />
    </>
  ),
  play: <polygon points="8,5 19,12 8,19" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="1.5" />,
  send: (
    <>
      <path d="M5 12h14" />
      <polyline points="13,6 19,12 13,18" />
    </>
  ),
  dice: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <circle cx="9" cy="9" r="0.9" fill="currentColor" />
      <circle cx="15" cy="9" r="0.9" fill="currentColor" />
      <circle cx="12" cy="12" r="0.9" fill="currentColor" />
      <circle cx="9" cy="15" r="0.9" fill="currentColor" />
      <circle cx="15" cy="15" r="0.9" fill="currentColor" />
    </>
  ),
  lock: (
    <>
      <rect x="6" y="11" width="12" height="9" rx="2" />
      <path d="M9 11V8a3 3 0 0 1 6 0v3" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21c-4-4.5-6-7.6-6-10.5a6 6 0 0 1 12 0c0 2.9-2 6-6 10.5z" />
      <circle cx="12" cy="10.5" r="2" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.7v.1" />
    </>
  ),
  check: <polyline points="5,12.5 10,17.5 19,7" />,
  warn: (
    <>
      <polygon points="12,4 21,20 3,20" />
      <path d="M12 10v4.5M12 17v.1" />
    </>
  ),
  door: (
    <>
      <path d="M13 4H6v16h7M10 12h10" />
      <polyline points="17,9 20,12 17,15" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20a6 6 0 0 1 12 0M16 5.2a3 3 0 0 1 0 5.6M17.5 14.3A6 6 0 0 1 21 20" />
    </>
  ),
  book: <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a1 1 0 0 1 1-1h9" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a8 8 0 0 0 10.5 10.5z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="M15.5 15.5L20 20" />
    </>
  ),
  tack: <path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7" />,
  bin: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />,
  save: (
    <>
      <path d="M12 4v11" />
      <polyline points="7.5,10.5 12,15 16.5,10.5" />
      <path d="M5 19h14" />
    </>
  ),
  quote: <path d="M5 16V11a4 4 0 0 1 4-4M5 16h4v-5H5M14 16V11a4 4 0 0 1 4-4M14 16h4v-5h-4" />,
  flag: <path d="M6 21V4M6 5h12l-3 4 3 4H6" />,
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

// ---- buttons -----------------------------------------------------------------

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary: the one main thing. quiet: text only. danger: takes something away. */
  look?: "default" | "primary" | "quiet" | "danger";
  icon?: IconName;
  small?: boolean;
}

export function Button({ look = "default", icon, small, className, children, type, ...rest }: ButtonProps) {
  return (
    <button type={type ?? "button"} className={cx("btn", `btn-${look}`, small && "btn-small", className)} {...rest}>
      {icon && <Icon name={icon} size={small ? 14 : 16} />}
      {children && <span>{children}</span>}
    </button>
  );
}

/** A button that is only an icon. `label` is what a screen reader says and the hover text. */
export function IconButton({
  icon,
  label,
  className,
  ...rest
}: { icon: IconName; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={cx("icon-btn", className)} aria-label={label} title={label} {...rest}>
      <Icon name={icon} />
    </button>
  );
}

// ---- portraits ---------------------------------------------------------------

/** Initials on a colour that belongs to the name. Pictures arrive in a later version. */
export function Portrait({ name, size = 32 }: { name: string; size?: number }) {
  const style = { "--hue": hueOf(name), width: size, height: size, fontSize: Math.round(size * 0.38) } as CSSProperties;
  return (
    <span className="portrait" style={style} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}

// ---- dialogs -----------------------------------------------------------------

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
    <dialog
      ref={ref}
      className={cx("modal", wide && "modal-wide")}
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        // A press on the dimmed area outside the box closes it.
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-box">
        <header className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </dialog>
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
      <Icon name={kind === "ok" ? "check" : kind === "info" ? "info" : "warn"} />
      <div className="notice-text">{children}</div>
      {onDismiss && <IconButton icon="close" label="Dismiss" onClick={onDismiss} />}
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="spinner" role="status">
      <span className="spinner-dot" />
      <span className="spinner-dot" />
      <span className="spinner-dot" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function Loading({ what }: { what: string }) {
  return (
    <div className="loading">
      <Spinner label={`Loading ${what}`} />
    </div>
  );
}
