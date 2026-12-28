// Big changes: what the world wants to do to this story, asked before it is so.
//
// A death, a war, a place destroyed never interrupts a scene. It waits here
// until the scene has ended, with what caused it, which stories it touches
// and how the player's character would come to hear. Nothing on this page is
// decided by the screen: every answer goes to the server, which decides what
// it means.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CHANGE_LABEL, type ChangeAsk, type ChangeChoice, type ChangesPage } from "../../shared/world.ts";
import { formatStoryTime } from "../../shared/time.ts";
import { api, messageOf } from "../api.ts";
import { href, PageError } from "../App.tsx";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";

/** What each answer does, in a line. */
const ANSWER_HINT: Record<ChangeChoice, string> = {
  let: "It is true from now on, for every story in this world.",
  change: "Write what happens instead. That becomes true.",
  not_now: "It stays possible, and asks again after a couple of scenes.",
  never: "It is kept out of this world for good.",
};

/** How an answered one is put. */
const ANSWERED: Record<ChangeChoice, string> = {
  let: "You let it happen",
  change: "You changed it",
  not_now: "Put off",
  never: "Kept out for good",
};

export function Changes({
  worldId,
  storyId,
  onChanged,
}: {
  worldId: string;
  storyId: number;
  /** Told after an answer was given, so that a page around this one can keep up. */
  onChanged?: () => void;
}) {
  const [view, setView] = useState<ChangesPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rewriting, setRewriting] = useState<ChangeAsk | null>(null);

  const load = useCallback(async () => {
    try {
      setView(await api.changes(worldId, storyId));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId, storyId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <PageError message={error} onRetry={() => void load()} />
    );
  }
  if (!view) {
    return (
      <main className="page">
        <Loading what="what has changed" />
      </main>
    );
  }

  async function answer(ask: ChangeAsk, choice: ChangeChoice, text = ""): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    try {
      setView(await api.answerChange(worldId, storyId, ask.id, choice, text));
      onChanged?.();
      return true;
    } catch (err) {
      setProblem(messageOf(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <main className="page">
        <div className="page-head">
          <div>
            <h1>Big changes</h1>
            <p>
              The world keeps moving while you play. A big change, such as a death or a place destroyed, never breaks into a scene. It waits here until the scene has ended, and it is not true for your
              story until you say so. Smaller things simply happen, and reach your character the way they would in life.
            </p>
          </div>
        </div>
        {problem && <Notice onDismiss={() => setProblem(null)}>{problem}</Notice>}

        <section className="section" data-changes="waiting">
          <div className="section-head">
            <h3>
              Waiting for your answer <span className="fine">{view.waiting.length > 0 ? view.waiting.length : ""}</span>
            </h3>
          </div>
          {view.waiting.length === 0 ? (
            <div className="empty">
              <p>Nothing big is waiting. Questions arrive when a scene ends.</p>
            </div>
          ) : (
            <ul className="memory-list">
              {view.waiting.map((a) => (
                <li key={a.id} className="card change" data-change={a.id}>
                  <p className="fact-text">{a.what}</p>
                  <AskFacts ask={a} />
                  <div className="change-answers">
                    {(["let", "change", "not_now", "never"] as const)
                      .filter((choice) => choice !== "change" || a.canChange)
                      .map((choice) => (
                        <Button
                          key={choice}
                          small
                          look={choice === "let" ? "primary" : "default"}
                          disabled={busy}
                          onClick={() => (choice === "change" ? setRewriting(a) : void answer(a, choice))}
                        >
                          {CHANGE_LABEL[choice]}
                        </Button>
                      ))}
                  </div>
                  <ul className="told-words" aria-label="What each answer does">
                    {(["let", "change", "not_now", "never"] as const)
                      .filter((choice) => choice !== "change" || a.canChange)
                      .map((choice) => (
                        <li key={choice}>
                          <b>{CHANGE_LABEL[choice]}.</b> {ANSWER_HINT[choice]}
                        </li>
                      ))}
                  </ul>
                  {!a.canChange && <p className="fine">Another story has already shown this happen, so its words cannot be rewritten here.</p>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="section" data-changes="moved">
          <div className="section-head">
            <h3>What else has moved</h3>
          </div>
          {view.moved.length === 0 ? (
            <p className="fine">Nothing that would have reached your character yet.</p>
          ) : (
            <ul className="memory-list">
              {view.moved.map((m, i) => (
                <li key={i} className="card" data-moved={i}>
                  <p className="fact-text">{m.what}</p>
                  <div className="fact-meta">
                    {m.where}. {formatStoryTime(m.when)}.
                  </div>
                  <div className="fact-badges">
                    <span className="badge">{m.how.charAt(0).toUpperCase() + m.how.slice(1)}</span>
                    <span className="badge">{m.told ? "The story has told it" : "Not told in the story yet"}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {view.answered.length > 0 && (
          <section className="section" data-changes="answered">
            <div className="section-head">
              <h3>Answered</h3>
            </div>
            <ul className="memory-list">
              {view.answered.map((a) => (
                <li key={a.id} className="card" data-answered={a.id}>
                  <p className="fact-text">{a.answer === "change" && a.changedTo ? a.changedTo : a.what}</p>
                  {a.answer === "change" && a.changedTo && <p className="fine">Asked as: {a.what}</p>}
                  <div className="fact-meta">
                    {a.where}. {formatStoryTime(a.when)}.
                  </div>
                  <div className="fact-badges">
                    <span className="badge">{a.answer === "" ? "" : ANSWERED[a.answer]}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="fine">
          The people, places and plots of {view.world.name} are on <a href={href.world(view.world.id)}>the world's own pages</a>. Going there leaves the story, which is kept.
        </p>
      </main>

      {rewriting && (
        <RewriteForm
          ask={rewriting}
          busy={busy}
          onClose={() => setRewriting(null)}
          onSave={async (text) => {
            if (await answer(rewriting, "change", text)) setRewriting(null);
          }}
        />
      )}
    </>
  );
}

/** The three things every big change has to say for itself. */
function AskFacts({ ask }: { ask: ChangeAsk }) {
  return (
    <dl className="change-facts">
      <dt>Where and when</dt>
      <dd>
        {ask.where}. {formatStoryTime(ask.when)}.
      </dd>
      <dt>Who</dt>
      <dd>{ask.who}</dd>
      <dt>What caused it</dt>
      <dd>{ask.cause}</dd>
      <dt>Stories it touches</dt>
      <dd>{ask.touches.length > 0 ? ask.touches.join(", ") : "This one"}</dd>
      <dt>How your character would hear</dt>
      <dd>{ask.hears}</dd>
    </dl>
  );
}

function RewriteForm({ ask, busy, onSave, onClose }: { ask: ChangeAsk; busy: boolean; onSave: (text: string) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState(ask.what);

  function save(e: FormEvent): void {
    e.preventDefault();
    void onSave(text);
  }

  return (
    <Modal
      title="Change what happens"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="change-form" disabled={busy || text.trim().length < 2 || text.trim() === ask.what.trim()}>
            Make it so
          </Button>
        </>
      }
    >
      <form id="change-form" className="form" onSubmit={save}>
        <Field label="What happens instead" hint="One sentence, with the names in it. It becomes true for every story in this world, in place of what was asked. Where and when stay as they were.">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={400} required autoFocus />
        </Field>
        <p className="fine">What caused it: {ask.cause}</p>
      </form>
    </Modal>
  );
}
