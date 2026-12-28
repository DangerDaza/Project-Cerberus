// Story intros: the list a world keeps, on its Stories page, and the choice of
// one where a new story is begun.

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { INTRO_LIMITS, introWords, readIntroFile, type Intro } from "../../shared/stintro.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { ConfirmDelete } from "../deleting.tsx";
import { Button, Field, Fold, Modal, Notice, ToldPick } from "../ui.tsx";

const short = (text: string, max = 180): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, flat.lastIndexOf(" ", max) || max).trimEnd()}…`;
};

/** Files are read here, in the browser, and what they hold is added to the world's list. */
function BringIn({ world, onAdded, small }: { world: WorldDetail; onAdded: (w: WorldDetail, first: Intro | undefined) => void; small?: boolean }) {
  const chooser = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  async function choose(files: File[]): Promise<void> {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    setSaid(null);
    const failed: string[] = [];
    const words: string[] = [];
    let added = 0;
    let had = 0;
    for (const file of files) {
      try {
        if (file.size > INTRO_LIMITS.fileBytes) throw new Error("That file is too large to hold an intro.");
        const read = readIntroFile(new Uint8Array(await file.arrayBuffer()), file.name);
        if (!read.ok) throw new Error(read.why);
        const got = await api.addIntros(world.id, read.intros);
        added += got.added.length;
        had += got.had.length;
        words.push(...read.said);
        onAdded(got.world, got.added[0] ?? got.had[0]);
      } catch (err) {
        failed.push(files.length === 1 ? messageOf(err) : `${file.name}: ${messageOf(err)}`);
      }
    }
    if (added > 0) words.unshift(`${added === 1 ? "1 intro" : `${added} intros`} came in.`);
    if (had > 0) words.push(`${had === 1 ? "1 was" : `${had} were`} in the list already.`);
    setSaid(words.length > 0 ? words.join(" ") : null);
    setError(failed.length > 0 ? failed.join(" ") : null);
    setBusy(false);
    if (chooser.current) chooser.current.value = "";
  }

  return (
    <>
      <Button small={small} onClick={() => chooser.current?.click()} disabled={busy}>
        {busy ? "Reading the file…" : "Bring in intros"}
      </Button>
      <input
        ref={chooser}
        type="file"
        accept=".png,.json,.txt,.md,image/png,application/json,text/plain,text/markdown"
        multiple
        hidden
        aria-label="A character card or text file with intros"
        onChange={(e) => void choose([...(e.target.files ?? [])])}
      />
      {said && (
        <span className="fine" role="status" data-intros-said>
          {said}
        </span>
      )}
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
    </>
  );
}

/** The world's intros, on its Stories page. */
export function Intros({ world, onChange }: { world: WorldDetail; onChange: (w: WorldDetail) => void }) {
  const [editing, setEditing] = useState<Intro | "new" | null>(null);
  return (
    <div className="form" data-intros>
      <div className="row">
        <BringIn world={world} onAdded={onChange} />
        <Button onClick={() => setEditing("new")}>Write an intro</Button>
        <span className="fine">A beginning a new story can open with. A SillyTavern character card brings in all of its first messages; a text file is one intro.</span>
      </div>
      {world.intros.length > 0 && (
        <Fold startsOpen={false}>
          <summary>Story intros ({world.intros.length})</summary>
          <div className="card-list">
            {world.intros.map((i) => (
              <button key={i.id} type="button" className="list-row" onClick={() => setEditing(i)}>
                <div className="list-row-main">
                  <div className="list-row-title">{i.title}</div>
                  <div className="list-row-sub">{short(i.text)}</div>
                </div>
              </button>
            ))}
          </div>
        </Fold>
      )}
      {editing && <IntroForm world={world} intro={editing === "new" ? null : editing} onClose={() => setEditing(null)} onChange={onChange} />}
    </div>
  );
}

function IntroForm({ world, intro, onClose, onChange }: { world: WorldDetail; intro: Intro | null; onClose: () => void; onChange: (w: WorldDetail) => void }) {
  const [title, setTitle] = useState(intro?.title ?? "");
  const [text, setText] = useState(intro?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onChange(intro ? await api.changeIntro(world.id, intro.id, { title, text }) : (await api.addIntros(world.id, [{ title, text, from: "" }])).world);
      onClose();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <>
      <Modal
        wide
        title={intro ? intro.title : "A new intro"}
        onClose={onClose}
        footer={
          <>
            <Button look="primary" type="submit" form="intro-form" disabled={busy || !text.trim()}>
              Save
            </Button>
            <Button onClick={onClose}>Cancel</Button>
            {intro && <Button onClick={() => setDeleting(true)}>Delete this intro</Button>}
          </>
        }
      >
        <form id="intro-form" className="form" onSubmit={(e) => void save(e)}>
          <Field label="Name" hint="Only for finding it in the list.">
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={INTRO_LIMITS.title} placeholder="An intro" autoFocus />
          </Field>
          <Field
            label="The intro"
            hint={
              <>
                {"{{user}}"} becomes the name of whoever you play{intro?.from ? `, and {{char}} becomes ${intro.from}` : ""}. A paragraph that opens with someone's name and a colon is said by them.
              </>
            }
          >
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} maxLength={INTRO_LIMITS.text} required />
          </Field>
          {error && <Notice>{error}</Notice>}
        </form>
      </Modal>
      {intro && deleting && (
        <ConfirmDelete
          title={`Delete ${intro.title}?`}
          word="Delete the intro"
          onKeep={() => setDeleting(false)}
          onDelete={async () => {
            onChange(await api.deleteIntro(world.id, intro.id));
            onClose();
          }}
        >
          <p>It leaves this list for good. Stories that already opened with it keep their opening.</p>
        </ConfirmDelete>
      )}
    </>
  );
}

/** How a new story opens: the picked intro, if any, and whether its words are used as they stand. */
export interface Opens {
  introId: number | null;
  asIs: boolean;
}

/** The choice of an intro in the form of a new story. `children` is the box for a story that opens with none. */
export function IntroPick({
  world,
  playerName,
  value,
  onPick,
  onWorld,
  children,
}: {
  world: WorldDetail;
  playerName: string;
  value: Opens;
  onPick: (next: Opens, intro: Intro | undefined) => void;
  onWorld: (w: WorldDetail) => void;
  children: ReactNode;
}) {
  const people = world.people.map((p) => p.name);
  const picked = world.intros.find((i) => i.id === value.introId);
  const others = picked ? world.intros.filter((i) => i.set === picked.set).length - 1 : 0;
  const pick = (intro: Intro | undefined): void => onPick({ ...value, introId: intro?.id ?? null }, intro);
  return (
    <>
      {world.intros.length > 0 && (
        <ToldPick<number>
          label="Which intro it opens with"
          options={[
            { id: 0, name: "No intro", about: "The narrator writes the opening." },
            ...world.intros.map((i) => ({ id: i.id, name: i.title, about: short(introWords(i, { playerName, people }).replace(/^\[([^\]\n]+)\] /gm, "$1: ")) })),
          ]}
          value={picked?.id ?? 0}
          onPick={(id) => pick(world.intros.find((i) => i.id === id))}
          data-intro-pick=""
        />
      )}
      <div className="row">
        <BringIn
          small
          world={world}
          onAdded={(w, first) => {
            onWorld(w);
            if (first) pick(first);
          }}
        />
        {world.intros.length === 0 && <span className="fine">From a SillyTavern character card or a text file, for the story to open with.</span>}
      </div>
      {picked ? (
        <ToldPick<"words" | "own">
          label="How the intro is used"
          options={[
            {
              id: "words",
              name: "Word for word",
              about: `The story opens with exactly these words.${others > 0 ? ` The ${others === 1 ? "other intro" : `${others} other intros`} it came with can be switched to on the story's page, until you write your first line.` : ""}`,
            },
            { id: "own", name: "The narrator writes from it", about: "The intro says what happens, and the narrator puts it in its own words." },
          ]}
          value={value.asIs ? "words" : "own"}
          onPick={(how) => onPick({ ...value, asIs: how === "words" }, undefined)}
        />
      ) : (
        children
      )}
    </>
  );
}
