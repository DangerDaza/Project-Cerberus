// What a person hides, in the cast panel and on a person's page: what is
// really so, what they say instead, what can be found about it, and what the
// story has shown so far.
//
// Only what you wrote yourself is ever here. A person for whom the app has
// sealed something looks exactly like a person who hides nothing.

import { useState, type FormEvent } from "react";
import { LIAR_SKILLS, MAX_CLUES, MAX_COVERS, type ClueInput, type Cover, type CoverInput, type LiarSkill, type Telling } from "../../shared/rules.ts";
import type { Person } from "../../shared/types.ts";
import { TakeAway } from "../deleting.tsx";
import { Button, Field, Modal, Notice } from "../ui.tsx";

export interface CoverActions {
  write: (personId: number, covers: CoverInput[], skill: LiarSkill) => Promise<boolean>;
  out: (coverId: number, reason: string) => Promise<boolean>;
  backIn: (coverId: number) => Promise<boolean>;
}

/** A cover in the editor always carries its list of things to find, so that taking one off the list takes it away. */
type Draft = CoverInput & { clues: ClueInput[] };

const BLANK: Draft = { matter: "", truth: "", because: "", story: "", admits: "", clues: [] };
const BLANK_CLUE: ClueInput = { what: "", where: "", innocent: "", proof: false };

const SKILL_LABEL: Record<LiarSkill, string> = {
  clumsy: "Clumsy: gives the answer even when everyone can see otherwise",
  ordinary: "Ordinary: owns up to what can be checked on the spot",
  skilled: "Skilled: owns up to what can be checked, and is harder to read",
};

/** How one telling reads in the list. */
function tellingLine(t: Telling): string {
  if (t.how === "added") return `Added: ${t.detail}`;
  if (t.how === "against") return `Slipped: ${t.detail}${t.forced ? " (worn down or cornered at the time)" : ""}`;
  return "Gave the answer";
}

/** The chip under one person's name: how many things they hide, or the button that gives them one. */
export function CoverChip({ person, covers, busy, actions }: { person: Person; covers: Cover[]; busy: boolean; actions: CoverActions }) {
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const standing = covers.filter((c) => c.out === null).length;

  return (
    <div className="conditions">
      {covers.length > 0 ? (
        <button
          type="button"
          className="condition condition-phase"
          onClick={() => setOpen(true)}
          title={`What ${person.name} hides, and what they say instead. Your character does not know this.`}
        >
          Hides {standing}
          {standing < covers.length && <span className="phase-count">{covers.length - standing} out</span>}
        </button>
      ) : (
        <button type="button" className="condition condition-add" disabled={busy} onClick={() => setWriting(true)} aria-label={`Give ${person.name} something to hide`}>
          + Hides
        </button>
      )}
      {open && (
        <CoverDetails
          person={person}
          covers={covers}
          actions={actions}
          onClose={() => setOpen(false)}
          onEdit={() => {
            setOpen(false);
            setWriting(true);
          }}
        />
      )}
      {writing && (
        <CoversEditor person={person} existing={covers} onClose={() => setWriting(false)} onSave={(list, skill) => actions.write(person.id, list, skill)} />
      )}
    </div>
  );
}

function CoverDetails({ person, covers, actions, onClose, onEdit }: { person: Person; covers: Cover[]; actions: CoverActions; onClose: () => void; onEdit: () => void }) {
  const [busy, setBusy] = useState(false);
  const run = (work: () => Promise<boolean>): void => {
    setBusy(true);
    void work().finally(() => setBusy(false));
  };

  return (
    <Modal
      wide
      title={`What ${person.name} hides`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onEdit} disabled={busy}>
            Edit
          </Button>
          <Button look="primary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      {covers.map((c) => (
        <section key={c.id} className="cover">
          <h3 className="cover-matter">About {c.matter}</h3>
          <dl className="facts-list">
            <dt>What is really so</dt>
            <dd>{c.truth}</dd>
            {c.because && (
              <>
                <dt>Why they hide it</dt>
                <dd>{c.because}</dd>
              </>
            )}
            <dt>What they say instead</dt>
            <dd>{c.story}</dd>
            {c.does && (
              <>
                <dt>What they do once it is out</dt>
                <dd>{c.does}</dd>
              </>
            )}
            {c.orElse && (
              <>
                <dt>If that can't happen any more</dt>
                <dd>{c.orElse}</dd>
              </>
            )}
            {c.admits && (
              <>
                <dt>What they own up to</dt>
                <dd>{c.admits}</dd>
              </>
            )}
          </dl>
          {c.tellings.length > 0 ? (
            <>
              <p className="cover-heading">What the story has shown them say</p>
              <ol className="cover-said">
                {c.tellings.map((t) => (
                  <li key={t.id} className={t.how === "against" ? "cover-slip" : undefined}>
                    <span>{tellingLine(t)}</span>
                    <q>{t.quote}</q>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="fine">The story has not shown them speak about it yet.</p>
          )}
          {c.clues.length > 0 && (
            <>
              <p className="cover-heading">What can be found</p>
              <ul className="cover-said">
                {c.clues.map((k) => (
                  <li key={k.id}>
                    <span>
                      {k.what} ({k.where}){k.proof ? " · proof" : ""}
                      {k.proof && k.holds ? `. It shows: ${k.holds}` : ""}
                    </span>
                    {k.found ? <q>{k.found.quote}</q> : <span className="fine">Not found yet</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {c.doubts.length > 0 && (
            <>
              <p className="cover-heading">What the story showed against it that nobody planned</p>
              <ul className="cover-said">
                {c.doubts.map((d) => (
                  <li key={d.id} className="cover-slip">
                    <span>{d.detail}</span>
                    <q>{d.quote}</q>
                  </li>
                ))}
              </ul>
            </>
          )}
          {c.out ? (
            <Notice kind="info">
              The truth is out, so {person.name} no longer gives this answer.{" "}
              {c.out.origin === "player" ? `You marked it by hand: ${c.out.reason}` : `The story showed it: "${c.out.quote}"`}
              {c.out.origin === "player" && (
                <>
                  {" "}
                  <Button small onClick={() => run(() => actions.backIn(c.id))} disabled={busy}>
                    Take that back
                  </Button>
                </>
              )}
            </Notice>
          ) : (
            <Button small onClick={() => run(() => actions.out(c.id, ""))} disabled={busy}>
              The truth is out
            </Button>
          )}
        </section>
      ))}
      <p className="fine">
        The narrator is told what {person.name} answers about each of these, and never what is really so, so it has nothing to hint at. A
        second reader, which is told both, writes down what {person.name} says about it after each reply. Whatever they add to the answer,
        they keep to. Since the narrator cannot know what there is to find, only what is listed here can turn up, and only where it is.
        Finding proof brings the truth out. Your character does not know any of this.
      </p>
    </Modal>
  );
}

/** Write what a person hides, or change it. */
export function CoversEditor({
  person,
  existing,
  onClose,
  onSave,
}: {
  person: Person;
  existing: Cover[];
  onClose: () => void;
  /** Resolves true when it was saved. An empty list takes everything away. */
  onSave: (covers: CoverInput[], skill: LiarSkill) => Promise<boolean>;
}) {
  const [covers, setCovers] = useState<Draft[]>(
    existing.length > 0
      ? existing.map((c) => ({
          id: c.id,
          matter: c.matter,
          truth: c.truth,
          because: c.because,
          story: c.story,
          admits: c.admits,
          does: c.does ?? "",
          orElse: c.orElse ?? "",
          // Everything a thing to find carries is kept, also what this screen has no field for,
          // or saving here would quietly take it away.
          clues: c.clues.map((k) => ({
            id: k.id,
            what: k.what,
            where: k.where,
            innocent: k.innocent,
            proof: k.proof,
            ...(k.comes ? { comes: true } : {}),
            ...(k.holds ? { holds: k.holds } : {}),
          })),
        }))
      : [{ ...BLANK }],
  );
  const [skill, setSkill] = useState<LiarSkill>(existing[0]?.skill ?? "ordinary");
  const [busy, setBusy] = useState(false);
  const set = (index: number, key: "matter" | "truth" | "because" | "story" | "admits" | "does" | "orElse", value: string): void =>
    setCovers((old) => old.map((c, i) => (i === index ? { ...c, [key]: value } : c)));
  const setClues = (index: number, change: (clues: ClueInput[]) => ClueInput[]): void =>
    setCovers((old) => old.map((c, i) => (i === index ? { ...c, clues: change(c.clues) } : c)));
  const setClue = (index: number, at: number, more: Partial<ClueInput>): void =>
    setClues(index, (clues) => clues.map((k, j) => (j === at ? { ...k, ...more } : k)));
  const finish = (work: Promise<boolean>): void => {
    setBusy(true);
    void work.then((ok) => {
      if (ok) onClose();
      else setBusy(false);
    });
  };

  function submit(e: FormEvent): void {
    e.preventDefault();
    finish(onSave(covers, skill));
  }

  return (
    <Modal
      wide
      title={`What ${person.name} hides`}
      onClose={onClose}
      footer={
        <>
          {existing.length > 0 && (
            <TakeAway title={`Take away all that ${person.name} hides?`} sure="Every truth, every story told in its place and what can be found go for good." disabled={busy} onTake={() => finish(onSave([], skill))}>
              Take all of it away
            </TakeAway>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="covers-form" disabled={busy || covers.length === 0}>
            Save
          </Button>
        </>
      }
    >
      <form id="covers-form" className="form" onSubmit={submit}>
        <p className="muted">
          Up to {MAX_COVERS} things {person.name} hides. About each one they give the same answer every time, and about everything else
          they speak freely. The narrator is told the answer and never what is really so.
        </p>
        {covers.map((c, i) => (
          <fieldset key={c.id ?? `new-${i}`} className="phase-card">
            <legend>Thing {i + 1}</legend>
            <Field label="What it is about" hint="In words that give nothing away, such as: where she was last night.">
              <input type="text" value={c.matter} onChange={(e) => set(i, "matter", e.target.value)} maxLength={160} required />
            </Field>
            <Field label="What is really so" hint="Never sent to the narrator.">
              <textarea value={c.truth} onChange={(e) => set(i, "truth", e.target.value)} rows={2} maxLength={400} required />
            </Field>
            <Field label="What they say instead" hint="One short, believable answer. They give it every time.">
              <textarea value={c.story} onChange={(e) => set(i, "story", e.target.value)} rows={2} maxLength={400} required />
            </Field>
            <div className="form-two">
              <Field label="What they own up to" hint="If the asker can see or check it on the spot. The harmless part, and no more.">
                <input type="text" value={c.admits} onChange={(e) => set(i, "admits", e.target.value)} maxLength={300} />
              </Field>
              <Field label="Why they hide it" hint="For you. It is not sent to the narrator either.">
                <input type="text" value={c.because} onChange={(e) => set(i, "because", e.target.value)} maxLength={240} />
              </Field>
            </div>
            <p className="cover-heading">What {person.name} does once it is out</p>
            <p className="fine">
              Decide it now, and it happens: when the truth comes out, the next reply shows it done, and nobody is in time to stop it. Leave both empty and nothing follows by itself.
            </p>
            <div className="form-two">
              <Field label="What they do" hint="As done, such as: he burns the warehouse down with the men inside.">
                <textarea value={c.does ?? ""} onChange={(e) => set(i, "does", e.target.value)} rows={2} maxLength={300} />
              </Field>
              <Field label="If that can't happen any more" hint="What they do instead, when the story has made the first impossible.">
                <textarea value={c.orElse ?? ""} onChange={(e) => set(i, "orElse", e.target.value)} rows={2} maxLength={300} />
              </Field>
            </div>
            <p className="cover-heading">What can be found about it</p>
            <p className="fine">
              The narrator is never told what is really so, so it cannot decide what there is to find. Only what you list here can turn
              up, and only when the story is at that place. With nothing listed, nothing turns up.
            </p>
            {c.clues.map((k, j) => (
              <div key={k.id ?? `new-${j}`} className="clue-card">
                <div className="form-two">
                  <Field label={`What is found (${j + 1})`} hint="As the story would show it.">
                    <input type="text" value={k.what} onChange={(e) => setClue(i, j, { what: e.target.value })} maxLength={300} required />
                  </Field>
                  <Field label={`Where it is (${j + 1})`} hint="A place, a person or a thing. The story has to be there.">
                    <input type="text" value={k.where} onChange={(e) => setClue(i, j, { where: e.target.value })} maxLength={160} required />
                  </Field>
                </div>
                {!k.proof && (
                  <Field label={`The ordinary explanation (${j + 1})`} hint="What anyone would say it is. Every clue has one, or it is proof.">
                    <input type="text" value={k.innocent} onChange={(e) => setClue(i, j, { innocent: e.target.value })} maxLength={300} required />
                  </Field>
                )}
                <label className="check">
                  <input type="checkbox" checked={k.proof} onChange={(e) => setClue(i, j, { proof: e.target.checked })} />
                  <span>This is proof ({j + 1}): it has no ordinary explanation, and finding it brings the truth out</span>
                </label>
                {k.proof && (
                  <Field
                    label={`What it shows (${j + 1})`}
                    hint="What whoever finds it reads or sees, in plain words. The narrator shows exactly this and makes up nothing more. Left empty, it shows the truth of the matter."
                  >
                    <textarea value={k.holds ?? ""} onChange={(e) => setClue(i, j, { holds: e.target.value })} rows={2} maxLength={900} />
                  </Field>
                )}
                <Button small onClick={() => setClues(i, (clues) => clues.filter((_, n) => n !== j))}>
                  Remove what is found ({j + 1})
                </Button>
              </div>
            ))}
            {c.clues.length < MAX_CLUES && (
              <Button small onClick={() => setClues(i, (clues) => [...clues, { ...BLANK_CLUE }])}>
                Add something that can be found
              </Button>
            )}
            {covers.length > 1 && (
              <Button small onClick={() => setCovers((old) => old.filter((_, j) => j !== i))}>
                Remove thing {i + 1}
              </Button>
            )}
          </fieldset>
        ))}
        {covers.length < MAX_COVERS && (
          <Button onClick={() => setCovers((old) => [...old, { ...BLANK }])}>
            Add something else they hide
          </Button>
        )}
        <Field label="How well they keep it straight" hint="How hard it is for your character to tell that they are lying, when you have them read.">
          <select value={skill} onChange={(e) => setSkill(e.target.value as LiarSkill)}>
            {LIAR_SKILLS.map((s) => (
              <option key={s} value={s}>
                {SKILL_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
      </form>
    </Modal>
  );
}
