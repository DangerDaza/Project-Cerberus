// A mystery: the one thing a story has to find out. The page knows only what
// the player may know: the question, what has been found, and the answer once
// it is out or has been asked for.

import { useCallback, useEffect, useState } from "react";
import { formatStoryTime } from "../../shared/time.ts";
import { MYSTERY_LINE, type TruthNow } from "../../shared/truth.ts";
import { api, messageOf } from "../api.ts";
import { PageError } from "../App.tsx";
import { chapterWord } from "../atlas/chapters.ts";
import { ConfirmDelete } from "../deleting.tsx";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";

/** `stamp` changes whenever the story does. */
export function Mystery({ worldId, storyId, stamp }: { worldId: string; storyId: number; stamp: string }) {
  const [now, setNow] = useState<TruthNow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [about, setAbout] = useState("");
  const [asking, setAsking] = useState<"tell" | "drop" | null>(null);

  const load = useCallback(
    () =>
      api.mystery(worldId, storyId).then(
        (next) => {
          setNow(next);
          setError(null);
        },
        (err: unknown) => setError(messageOf(err)),
      ),
    [worldId, storyId],
  );
  useEffect(() => void load(), [load, stamp]);
  const making = now?.making === true;
  useEffect(() => {
    if (!making) return;
    const again = setInterval(() => void load(), 2_000);
    return () => clearInterval(again);
  }, [making, load]);

  const run = (job: Promise<TruthNow>): void => {
    setProblem(null);
    setAsking(null);
    job.then(setNow, (err: unknown) => setProblem(messageOf(err)));
  };

  if (error && !now) return <PageError message={error} onRetry={() => void load()} />;
  if (!now) {
    return (
      <main className="page">
        <Loading what="the mystery" />
      </main>
    );
  }
  const m = now.mystery;
  return (
    <main className="page" aria-labelledby="page-title">
      <div className="page-head">
        <div>
          <h1 id="page-title">{chapterWord("mystery")}</h1>
          <p>Something for your character to find out. Its answer is settled already, and it is not told here until you find it or ask.</p>
        </div>
      </div>
      {problem && <Notice onDismiss={() => setProblem(null)}>{problem}</Notice>}
      {now.failed && <Notice>{now.failed}</Notice>}

      {now.making && (
        <section className="section">
          <p role="status">One is being thought up and checked. It takes a few minutes, and you can play on meanwhile.</p>
          <div className="ext-row">
            <Button onClick={() => run(api.dropMystery(worldId, storyId))}>Stop</Button>
          </div>
        </section>
      )}

      {m && (
        <section className="section">
          <h2>{m.question}</h2>
          {m.found.length === 0 && !m.answer && <p className="muted">Nothing found yet. The first sign of it comes to your character by itself.</p>}
          {m.found.length > 0 && (
            <>
              <h3>Found so far</h3>
              <ul className="ext-uses">
                {m.found.map((f) => (
                  <li key={f.what}>
                    {f.what} {f.at && <span className="muted">{formatStoryTime(f.at)}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {m.answer && (
            <>
              <h3>{m.solved ? "It has come out" : "The answer"}</h3>
              <p>
                <b>{m.answer.who}.</b> {m.answer.truth}
              </p>
              {m.answer.because && <p className="muted">{m.answer.because}</p>}
              {!m.solved && <p className="fine">Your character doesn't know this yet. The story goes on as it was.</p>}
            </>
          )}
          {!now.making && (
            <div className="ext-row">
              {!m.answer && <Button onClick={() => setAsking("tell")}>Tell me the answer</Button>}
              <Button onClick={() => setAsking("drop")}>Take it out of the story</Button>
            </div>
          )}
        </section>
      )}

      {!now.making && (!m || m.solved) && (
        <section className="section">
          {m && <h3>Another one</h3>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(api.beginMystery(worldId, storyId, about));
            }}
          >
            <Field label="What should it be about?" hint="Leave it empty to be surprised.">
              <input value={about} maxLength={MYSTERY_LINE} placeholder="Something stolen, someone missing, an old lie" onChange={(e) => setAbout(e.target.value)} />
            </Field>
            <div className="ext-row">
              <Button type="submit" look="primary">
                Think one up
              </Button>
            </div>
          </form>
          <p className="fine">It is built out of the people and places your world has, by the AI that writes the story, in two to six requests. The answer never goes to the prompt log.{m ? " The new one takes the place of this one." : ""}</p>
        </section>
      )}

      {asking === "tell" && (
        <Modal
          title="Tell you the answer?"
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button onClick={() => setAsking(null)}>Let me find it</Button>
              <Button look="danger" onClick={() => run(api.tellMystery(worldId, storyId))}>
                Tell me
              </Button>
            </>
          }
        >
          <div className="confirm-words">
            <p>It can't be untold. Nothing changes in the story: your character still has it to find.</p>
          </div>
        </Modal>
      )}
      {asking === "drop" && (
        <ConfirmDelete
          title="Take the mystery out?"
          word="Take it out"
          onKeep={() => setAsking(null)}
          onDelete={async () => {
            setNow(await api.dropMystery(worldId, storyId));
            setAsking(null);
          }}
        >
          <p>Its answer goes, with the clues that are left. What the story has already shown stays as it was told. It can't be brought back.</p>
        </ConfirmDelete>
      )}
    </main>
  );
}
