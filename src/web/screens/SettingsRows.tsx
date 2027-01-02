// What a page of Settings is made of: a section's page, and the rows on it.
//
// A row is a name, one line of plain words and the control at its right.
// "More" opens the long text, so nothing that used to stand in a paragraph is
// lost, and nothing has to be read to find a switch.

import { createContext, useContext, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import type { SibylJob } from "../../shared/sibyl.ts";
import type { AppState, HeadJob, NarratorJob, NoteTakerJob, TrackerJob } from "../../shared/types.ts";
import type { PretendJob } from "../../shared/world.ts";
import { useApp } from "../App.tsx";
import { partWord, SETTINGS_SECTIONS } from "./settingsOrder.ts";

/** The section of Settings that is open. Every section stays loaded, so what is half typed in one is still there when you come back to it. */
export const OpenSection = createContext("");

/** Whether a section is the one in sight: what only matters then is asked for then. */
export const useSectionOpen = (id: string): boolean => useContext(OpenSection) === id;

/** One section's rows, shown while it is the one picked in the list. Its name and what it is about stand over it, in the page's own heading (Settings.tsx). */
export function SectionPage({ id, children }: { id: string; children: ReactNode }) {
  const open = useSectionOpen(id);
  const section = SETTINGS_SECTIONS.find((s) => s.id === id)!;
  return (
    <section className="set-section" data-section={id} aria-label={section.name} hidden={!open}>
      {children}
    </section>
  );
}

type Data = { [data: `data-${string}`]: string | boolean | undefined };

interface RowProps {
  /** The part of Settings this row is: its element has id="settings-<part>". Left out for a row that belongs to the one above. */
  part?: string;
  /** What it is called. Left out for a part, which goes by the name the order of Settings gives it. */
  name?: string;
  /** One choice holds in every world, on a page of one world's settings. */
  every?: boolean;
  /** What it does, in one plain line. */
  line?: ReactNode;
  /** The long text, behind "More". */
  more?: ReactNode;
  /** The control at the right of the row. */
  control?: ReactNode;
  /** The id of that control, when the row's name is its label. */
  labelFor?: string;
  /** It belongs to the row above it. */
  under?: boolean;
  /** What stands under the row, as wide as the page. */
  children?: ReactNode;
}

export function Row({ part, name, every, line, more, control, labelFor, under, children, ...data }: RowProps & Data) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const Name = under ? "h4" : "h3";
  const called = name ?? (part ? partWord(part) : "");
  return (
    <div className="set-row" id={part ? `settings-${part}` : undefined} data-under={under || undefined} {...data}>
      <div className="set-words">
        <Name className="set-name">
          {labelFor ? <label htmlFor={labelFor}>{called}</label> : called}
          {every && <span className="badge">Every world</span>}
        </Name>
        {(line || more) && (
          <p className="set-line" id={`${id}-line`}>
            {line}
            {more && (
              <>
                {line ? " " : ""}
                <button type="button" className="set-more-word" aria-expanded={open} aria-controls={`${id}-more`} onClick={() => setOpen(!open)}>
                  {open ? "Less" : "More"}
                </button>
              </>
            )}
          </p>
        )}
      </div>
      {control && <div className="set-control">{control}</div>}
      {more && (
        <div className="set-more" id={`${id}-more`} hidden={!open}>
          {more}
        </div>
      )}
      {children && <div className="set-body">{children}</div>}
    </div>
  );
}

/** A switch: a tick box drawn as a bar with a block that stands right when it is on. */
export function Switch({ checked, onSet, ...rest }: { checked: boolean; onSet: (on: boolean) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "checked" | "onChange">) {
  return <input type="checkbox" className="switch" checked={checked} onChange={(e) => onSet(e.target.checked)} {...rest} />;
}

/** A row whose control is one switch, and whose name is that switch's label. */
export function SwitchRow({ checked, disabled, onSet, input, ...row }: Omit<RowProps, "control" | "labelFor"> & Data & { checked: boolean; disabled?: boolean; onSet: (on: boolean) => void; /** Marks for the switch itself. */ input?: Data }) {
  const id = useId();
  return <Row {...row} labelFor={id} control={<Switch id={id} checked={checked} disabled={disabled} onSet={onSet} {...input} />} />;
}

/** A line under the rows of a page: where something that is not on it is set. */
export function Footnote({ children }: { children: ReactNode }) {
  return <p className="fine set-foot">{children}</p>;
}

/** Said when something could not be saved. Settings shows it over the page, where it is seen from any row. */
export const SettingsFail = createContext<(err: unknown) => void>(() => undefined);
export const useFail = (): ((err: unknown) => void) => useContext(SettingsFail);

/** A row's one switch, saved as it is turned: the app is told what the server answers, and a failure is said over the page. */
export function useTurn(): (work: Promise<AppState>) => void {
  const { setApp } = useApp();
  const fail = useFail();
  return (work) => void work.then(setApp, fail);
}

export interface Saved<J> {
  /** The piece as it stands: the app's own copy, or what is on its way there. */
  now: J;
  save: (change: Partial<J>) => void;
}

/**
 * Something kept as one piece that several controls change a part of: a job
 * with its AI, model and effort. What is shown is the app's own copy, so two
 * places that change the same piece never work from an old one. Each change
 * is made to the piece as it stands by then, and they are sent one by one.
 */
export function useSaved<J extends object>(kept: J, send: (next: J) => Promise<AppState>): Saved<J> {
  const { setApp } = useApp();
  const fail = useFail();
  const [draft, setDraft] = useState<J | null>(null);
  const newest = useRef(kept);
  const waiting = useRef(0);
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  if (waiting.current === 0) newest.current = kept;

  function save(change: Partial<J>): void {
    const next = { ...newest.current, ...change };
    newest.current = next;
    waiting.current += 1;
    setDraft(next);
    sending.current = sending.current
      .then(() => send(next))
      .then(setApp)
      .catch(fail)
      .finally(() => {
        waiting.current -= 1;
        if (waiting.current === 0) setDraft(null);
      });
  }

  return { now: draft ?? kept, save };
}

/** Every job's AI, model and effort, each kept as one piece. Several pages of Settings change a part of one: the table under AI, and the switch that turns the job on. */
export interface Jobs {
  narrator: Saved<NarratorJob>;
  noteTaker: Saved<NoteTakerJob>;
  tracker: Saved<TrackerJob>;
  evil: Saved<HeadJob>;
  chaos: Saved<HeadJob>;
  pretend: Saved<PretendJob>;
  sibyl: Saved<SibylJob>;
}

export const JobsContext = createContext<Jobs | null>(null);

export function useJobs(): Jobs {
  const jobs = useContext(JobsContext);
  if (!jobs) throw new Error("useJobs must be used inside Settings");
  return jobs;
}
