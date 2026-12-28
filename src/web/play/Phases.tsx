// Phases in the cast panel and in a person's page: where someone stands,
// moving them on by hand, and writing their phases.
//
// Only phases you can see are ever here. A person whose phases are sealed
// looks exactly like a person who has none.

import { useState, type FormEvent } from "react";
import { MAX_PHASES, MIN_PHASES, type Arc, type PhaseCard } from "../../shared/rules.ts";
import type { Person } from "../../shared/types.ts";
import { TakeAway } from "../deleting.tsx";
import { Button, Field, Modal, Notice } from "../ui.tsx";

export interface PhaseActions {
  write: (personId: number, phases: PhaseCard[]) => Promise<boolean>;
  clear: (personId: number) => Promise<boolean>;
  moveOn: (arcId: number) => Promise<boolean>;
  stay: (arcId: number) => Promise<boolean>;
}

const BLANK: PhaseCard = { name: "", wants: "", does: "", ifAsked: "", movesOnWhen: "" };

/** The chip under one person's name: the phase they are in, or the button that gives them phases. */
export function PhaseChip({ person, arc, busy, actions }: { person: Person; arc: Arc | undefined; busy: boolean; actions: PhaseActions }) {
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const phase = arc?.phases[arc.current];

  return (
    <div className="conditions">
      {arc && phase ? (
        <button
          type="button"
          className="condition condition-phase"
          onClick={() => setOpen(true)}
          title={`Phase ${arc.current + 1} of ${arc.phases.length}. Your character does not know this.`}
        >
          {phase.name}
          <span className="phase-count">
            {arc.current + 1} of {arc.phases.length}
          </span>
          {arc.next && <span className="phase-next" aria-label="Moves on when this scene ends" />}
        </button>
      ) : (
        <button type="button" className="condition condition-add" disabled={busy} onClick={() => setWriting(true)} aria-label={`Give ${person.name} phases`}>
          + Phases
        </button>
      )}
      {open && arc && (
        <PhaseDetails
          person={person}
          arc={arc}
          actions={actions}
          onClose={() => setOpen(false)}
          onEdit={() => {
            setOpen(false);
            setWriting(true);
          }}
        />
      )}
      {writing && (
        <PhasesEditor
          person={person}
          existing={arc?.phases}
          onClose={() => setWriting(false)}
          onSave={(phases) => actions.write(person.id, phases)}
          onClear={arc ? () => actions.clear(person.id) : undefined}
        />
      )}
    </div>
  );
}

function PhaseDetails({ person, arc, actions, onClose, onEdit }: { person: Person; arc: Arc; actions: PhaseActions; onClose: () => void; onEdit: () => void }) {
  const [busy, setBusy] = useState(false);
  const phase = arc.phases[arc.current];
  const nextPhase = arc.phases[arc.current + 1];
  const run = (work: () => Promise<boolean>): void => {
    setBusy(true);
    void work().then((ok) => {
      if (ok) onClose();
      else setBusy(false);
    });
  };
  if (!phase) return null;

  return (
    <Modal
      title={`${person.name}: ${phase.name}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onEdit} disabled={busy}>
            Edit phases
          </Button>
          {arc.next ? (
            <Button onClick={() => run(() => actions.stay(arc.id))} disabled={busy}>
              Keep them here
            </Button>
          ) : (
            nextPhase && (
              <Button look="primary" onClick={() => run(() => actions.moveOn(arc.id))} disabled={busy}>
                Move on when this scene ends
              </Button>
            )
          )}
        </>
      }
    >
      <dl className="facts-list">
        <dt>Phase</dt>
        <dd>
          {arc.current + 1} of {arc.phases.length}
        </dd>
        {phase.wants && (
          <>
            <dt>Wants now</dt>
            <dd>{phase.wants}</dd>
          </>
        )}
        <dt>What they do</dt>
        <dd>{phase.does}</dd>
        {phase.ifAsked && (
          <>
            <dt>If asked what is wrong</dt>
            <dd>{phase.ifAsked}</dd>
          </>
        )}
        {phase.movesOnWhen && (
          <>
            <dt>Moves on when</dt>
            <dd>{phase.movesOnWhen}</dd>
          </>
        )}
        {nextPhase && (
          <>
            <dt>Next</dt>
            <dd>{nextPhase.name}</dd>
          </>
        )}
      </dl>
      {arc.next && (
        <Notice kind="info">
          {person.name} moves on to "{arc.phases[arc.next.to]?.name}" when this scene ends.
          {arc.next.quote ? ` The story showed it: "${arc.next.quote}"` : " You moved them on by hand."}
        </Notice>
      )}
      <p className="fine">
        The narrator is only ever told the phase {person.name} is in, never an earlier or a later one. Phases go forward only. A move takes
        hold when the scene ends, and earlier scenes are then told to the narrator in short, so pages of how {person.name} used to be do
        not outweigh how they are now.
      </p>
    </Modal>
  );
}

/** Write a person's phases, or change the ones they have. */
export function PhasesEditor({
  person,
  existing,
  onClose,
  onSave,
  onClear,
}: {
  person: Person;
  existing?: PhaseCard[];
  onClose: () => void;
  /** Resolves true when they were saved. */
  onSave: (phases: PhaseCard[]) => Promise<boolean>;
  /** Present when there are phases to take away. */
  onClear?: () => Promise<boolean>;
}) {
  const [phases, setPhases] = useState<PhaseCard[]>(existing && existing.length > 0 ? existing.map((p) => ({ ...p })) : [{ ...BLANK }, { ...BLANK }]);
  const [busy, setBusy] = useState(false);
  const set = (index: number, key: keyof PhaseCard, value: string): void =>
    setPhases((old) => old.map((p, i) => (i === index ? { ...p, [key]: value } : p)));
  const finish = (work: Promise<boolean>): void => {
    setBusy(true);
    void work.then((ok) => {
      if (ok) onClose();
      else setBusy(false);
    });
  };

  function submit(e: FormEvent): void {
    e.preventDefault();
    finish(onSave(phases));
  }

  return (
    <Modal
      wide
      title={`${person.name}'s phases`}
      onClose={onClose}
      footer={
        <>
          {onClear && (
            <TakeAway title={`Take away ${person.name}'s phases?`} sure="Every phase goes for good, with what was written in it. The person stays as they are." disabled={busy} onTake={() => finish(onClear())}>
              Take all phases away
            </TakeAway>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="phases-form" disabled={busy}>
            Save phases
          </Button>
        </>
      }
    >
      <form id="phases-form" className="form" onSubmit={submit}>
        <p className="muted">
          A phase is who {person.name} is for a stretch of the story. Write what they do, not what mood they are in: a mood gives the
          narrator nothing to play. The narrator is only ever told the phase they are in. They move on when the story shows what you
          write under "Moves on when", and the change takes hold when that scene ends.
        </p>
        {phases.map((p, i) => {
          const last = i === phases.length - 1;
          return (
            <fieldset key={i} className="phase-card">
              <legend>Phase {i + 1}</legend>
              <div className="form-two">
                <Field label={`Name of phase ${i + 1}`}>
                  <input type="text" value={p.name} onChange={(e) => set(i, "name", e.target.value)} maxLength={40} required placeholder={i === 0 ? "Friendly" : ""} />
                </Field>
                <Field label="What they want now">
                  <input type="text" value={p.wants} onChange={(e) => set(i, "wants", e.target.value)} maxLength={240} />
                </Field>
              </div>
              <Field label="What they do">
                <textarea value={p.does} onChange={(e) => set(i, "does", e.target.value)} rows={2} maxLength={400} required />
              </Field>
              <div className="form-two">
                <Field label="If asked what is wrong, they say">
                  <input type="text" value={p.ifAsked} onChange={(e) => set(i, "ifAsked", e.target.value)} maxLength={240} />
                </Field>
                {last ? (
                  <p className="fine phase-last">This is the last phase. Nothing moves them on from here.</p>
                ) : (
                  <Field label="Moves on when" hint="One clear event the story can show.">
                    <input type="text" value={p.movesOnWhen} onChange={(e) => set(i, "movesOnWhen", e.target.value)} maxLength={240} required />
                  </Field>
                )}
              </div>
              {phases.length > MIN_PHASES && (
                <Button small onClick={() => setPhases((old) => old.filter((_, j) => j !== i))}>
                  Remove phase {i + 1}
                </Button>
              )}
            </fieldset>
          );
        })}
        {phases.length < MAX_PHASES && (
          <Button onClick={() => setPhases((old) => [...old, { ...BLANK }])}>
            Add a phase
          </Button>
        )}
      </form>
    </Modal>
  );
}
