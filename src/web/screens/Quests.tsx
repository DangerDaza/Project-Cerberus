// Quests: what is owed, promised and aimed for in one story, at a glance.
//
// Each one is a note in the story's memory that is a debt, a promise or a
// goal. The story never closes one. When a reply shows it finished, it is
// asked here and on the play screen, with the line that shows it, and nothing
// is closed until you say yes.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MAX_QUEST_TEXT, QUEST_FAILED_LABEL, QUEST_KIND_LABEL, QUEST_KINDS, type Quest, type QuestEnd, type QuestKind, type QuestOffer } from "../../shared/rules.ts";
import type { QuestsView } from "../../shared/types.ts";
import { formatStoryTime } from "../../shared/time.ts";
import { api, messageOf } from "../api.ts";
import { PageError } from "../App.tsx";
import { chapterWord } from "../atlas/chapters.ts";
import { TakeAway } from "../deleting.tsx";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";

const SECTION: Record<QuestKind, { title: string; none: string }> = {
  debt: { title: "Owed", none: "Nothing is owed." },
  promise: { title: "Promised", none: "Nothing is promised." },
  goal: { title: "Aimed for", none: "Nothing is aimed for." },
};

/** How a closed quest is put, in a word or two. */
export function endLabel(q: Quest): string {
  if (q.state === "done") return "Done";
  if (q.state === "failed") return QUEST_FAILED_LABEL[q.kind];
  return "Ended on the Memory page";
}

/** The question a waiting quest asks, and the two answers to it. Used here and on the play screen. */
export function askWords(kind: QuestKind, how: QuestEnd, saidBy = ""): { question: string; yes: string } {
  const fell = QUEST_FAILED_LABEL[kind].toLowerCase();
  // When someone only says so, the question says whose word it is. The story has shown nothing.
  if (saidBy.trim()) {
    const who = saidBy.trim();
    if (how === "done") return { question: `${who} says this is done. The story has not shown it. Mark it done?`, yes: "Mark done" };
    return { question: `${who} says this is ${fell}. The story has not shown it. Close it as ${fell}?`, yes: `Mark ${fell}` };
  }
  if (how === "done") return { question: "The story shows this done. Mark it done?", yes: "Mark done" };
  return { question: `The story shows this ${fell}. Close it as ${fell}?`, yes: `Mark ${fell}` };
}

export function Quests({
  worldId,
  storyId,
  onChanged,
  of,
  storyTitle,
  quiet,
}: {
  worldId: string;
  storyId: number;
  /** On a character's own page: only what is between you and them. On the page of the character you play, all of it. */
  of?: { id: number; name: string };
  /** Said above the list there, when more than one story is listed. */
  storyTitle?: string;
  /** Nothing at all is drawn there while the story has nothing for them. */
  quiet?: boolean;
  /** Told after anything here changed, so that a page around this one can keep up. */
  onChanged?: () => void;
}) {
  const [view, setView] = useState<QuestsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Quest | "new" | null>(null);
  const [closing, setClosing] = useState<Quest | null>(null);

  const load = useCallback(async () => {
    try {
      setView(await api.quests(worldId, storyId));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId, storyId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return of ? <Notice>{error}</Notice> : <PageError message={error} onRetry={() => void load()} />;
  }
  if (!view) {
    return of ? (
      quiet ? null : <Loading what="the quests" />
    ) : (
      <main className="page">
        <Loading what="the quests" />
      </main>
    );
  }

  /** Runs one change and shows the list as it then stands. */
  async function run(change: () => Promise<QuestsView | unknown>): Promise<void> {
    setBusy(true);
    setProblem(null);
    try {
      const result = await change();
      // An answer comes back as the story's state, so the list is fetched again.
      setView(result && typeof result === "object" && "quests" in result && Array.isArray(result.quests) ? (result as QuestsView) : await api.quests(worldId, storyId));
      onChanged?.();
    } catch (err) {
      setProblem(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  /** The character you play has every quest of the story: each is theirs to pay, keep or reach. */
  const own = of !== undefined && of.id === view.story.playerId;
  const theirs = !of || own ? view.quests : view.quests.filter((q) => q.aboutIds.includes(of.id) || q.saidById === of.id);
  const open = theirs.filter((q) => q.state === "open");
  const closed = theirs.filter((q) => q.state !== "open").reverse();
  const player = view.people.find((p) => p.id === view.story.playerId)?.name ?? "your character";
  if (of && quiet && theirs.length === 0) return null;
  const Frame = of ? "section" : "main";

  return (
    <>
      <Frame className={of ? "section" : "page"} data-quests-of={of?.name}>
        {of ? (
          (storyTitle || own) && (
            <div className="section-head">
              <h4>{storyTitle ? `In “${storyTitle}”` : ""}</h4>
              {own && (
                <Button small onClick={() => setEditing("new")}>
                  Add one by hand
                </Button>
              )}
            </div>
          )
        ) : (
          <div className="page-head">
            <div>
              <h1>{chapterWord("quests")}</h1>
              <p>
                What is owed, promised and aimed for in this story, by {player} and by everyone else. Each one is a note in the story's memory. When the story shows one finished you are asked, with the
                line that shows it, and nothing is closed until you say yes.
              </p>
            </div>
            <div className="row">
              <Button onClick={() => setEditing("new")}>Add one by hand</Button>
            </div>
          </div>
        )}
        {problem && <Notice onDismiss={() => setProblem(null)}>{problem}</Notice>}

        {/* With nothing on the page at all, the line at its foot says so once. */}
        {theirs.length > 0 && (
          <div className="quest-columns">
            {QUEST_KINDS.map((kind) => {
              const mine = open.filter((q) => q.kind === kind);
              return (
                <section key={kind} className="section" data-quests={kind}>
                  <div className="section-head">
                    <h3>
                      {SECTION[kind].title} <span className="fine">{mine.length > 0 ? mine.length : ""}</span>
                    </h3>
                  </div>
                  {mine.length === 0 ? (
                    <p className="fine">{SECTION[kind].none}</p>
                  ) : (
                    <ul className="memory-list">
                      {mine.map((q) => (
                        <li key={q.id} className="card fact quest" data-quest={q.id}>
                          {q.offer && <Ask quest={q} offer={q.offer} busy={busy} onAnswer={(yes) => void run(() => api.answerQuest(worldId, storyId, q.offer!.id, yes))} />}
                          <p className="fact-text">{q.text}</p>
                          <QuestTrail quest={q} nameOf={(id) => view.people.find((p) => p.id === id)?.name ?? "someone"} />
                          <div className="fact-actions">
                            <Button small onClick={() => setClosing(q)} disabled={busy}>
                              Close it
                            </Button>
                            <Button small onClick={() => setEditing(q)} disabled={busy}>
                              Change
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        )}

        {closed.length > 0 && (
          <details className="section quest-closed" data-quests="closed">
            <summary>
              Closed <span className="fine">{closed.length}</span>
            </summary>
            <ul className="memory-list">
              {closed.map((q) => (
                <li key={q.id} className="card fact quest" data-quest={q.id}>
                  <div className="fact-top">
                    <p className="fact-text">{q.text}</p>
                    <div className="fact-badges">
                      <span className="badge">{QUEST_KIND_LABEL[q.kind]}</span>
                      <span className={q.state === "done" ? "badge badge-ok" : "badge badge-warn"}>{endLabel(q)}</span>
                    </div>
                  </div>
                  {q.closed?.quote ? <blockquote className="fact-quote">{q.closed.quote}</blockquote> : q.closed?.reason ? <p className="fine">{q.closed.reason}</p> : null}
                  <div className="fact-meta">
                    {q.closed?.by === "player" ? "Closed by you" : "Closed on your yes"}
                    {q.closed?.at ? `, ${formatStoryTime(q.closed.at) || q.closed.at}` : ""}
                  </div>
                  <div className="fact-actions">
                    <Button small onClick={() => void run(() => api.reopenQuest(worldId, storyId, q.id))} disabled={busy}>
                      Open it again
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}

        {theirs.length === 0 && (
          <div className="empty">
            <p>
              {of && !own
                ? `Nothing is owed, promised or aimed for between ${player} and ${of.name} yet.`
                : "Nothing is owed, promised or aimed for yet. When the story has someone owe, promise or set out to do something, it is listed here."}
            </p>
          </div>
        )}
      </Frame>

      {editing && (
        <QuestForm
          existing={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSave={(kind, text) => {
            const target = editing;
            setEditing(null);
            void run(() => (target === "new" ? api.addQuest(worldId, storyId, kind, text) : api.changeQuest(worldId, storyId, target.id, { kind, text })));
          }}
          onDrop={() => {
            const target = editing;
            setEditing(null);
            if (target !== "new") void run(() => api.dropQuest(worldId, storyId, target.id));
          }}
        />
      )}
      {closing && (
        <CloseForm
          quest={closing}
          onClose={() => setClosing(null)}
          onSave={(how, note) => {
            const target = closing;
            setClosing(null);
            void run(() => api.closeQuest(worldId, storyId, target.id, how, note));
          }}
        />
      )}
    </>
  );
}

/** The question a quest is waiting on, with the line that raised it. */
export function Ask({ quest, offer, busy, onAnswer }: { quest: Quest; offer: QuestOffer; busy: boolean; onAnswer: (yes: boolean) => void }) {
  const words = askWords(quest.kind, offer.how, offer.saidBy);
  return (
    <div className="quest-ask-inline" data-ask={offer.id}>
      <p className="quest-ask-question">{words.question}</p>
      <blockquote className="fact-quote">{offer.quote}</blockquote>
      <div className="row">
        <Button small look="primary" onClick={() => onAnswer(true)} disabled={busy}>
          {words.yes}
        </Button>
        <Button small onClick={() => onAnswer(false)} disabled={busy}>
          Not yet
        </Button>
      </div>
    </div>
  );
}

/** Where a quest came from, and what else is on record about it. */
function QuestTrail({ quest, nameOf }: { quest: Quest; nameOf: (id: number) => string }) {
  const first = quest.notes[0]!;
  // The line it was taken from, unless the note says the same thing word for word.
  const latest = quest.notes.at(-1)!;
  const earlier = quest.notes.slice(0, -1).filter((n) => n.text !== quest.text);
  return (
    <>
      <div className="fact-meta">
        {quest.origin === "player" ? "Written by you" : first.sceneSeq > 0 ? `From scene ${first.sceneSeq}` : "From the story"}
        {first.since ? `, ${formatStoryTime(first.since) || first.since}` : ""}
        {quest.saidById !== null ? `. Rests on ${nameOf(quest.saidById)}'s word` : ""}
      </div>
      {latest.quote && latest.quote !== quest.text && <blockquote className="fact-quote">{latest.quote}</blockquote>}
      {earlier.length > 0 && (
        <details className="quest-earlier">
          <summary>Earlier</summary>
          <ul>
            {earlier.map((n) => (
              <li key={n.factId} className={n.stands ? undefined : "quest-replaced"}>
                {n.text}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function QuestForm({ existing, onSave, onDrop, onClose }: { existing?: Quest; onSave: (kind: QuestKind, text: string) => void; onDrop: () => void; onClose: () => void }) {
  const [kind, setKind] = useState<QuestKind>(existing?.kind ?? "debt");
  const [text, setText] = useState(existing?.text ?? "");

  function save(e: FormEvent): void {
    e.preventDefault();
    if (text.trim()) onSave(kind, text.trim());
  }

  return (
    <Modal
      title={existing ? "Change a quest" : "A new quest"}
      onClose={onClose}
      footer={
        <>
          {existing && (
            <TakeAway title="Take this quest off the list?" sure="It stops being a quest, and cannot be put back on the list. Its note stays in memory." disabled={false} onTake={onDrop}>
              Take it off the list
            </TakeAway>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="quest-form" disabled={!text.trim()}>
            Save
          </Button>
        </>
      }
    >
      <form id="quest-form" className="form" onSubmit={save}>
        <Field label="What it is">
          <select value={kind} onChange={(e) => setKind(e.target.value as QuestKind)}>
            {QUEST_KINDS.map((k) => (
              <option key={k} value={k}>
                {QUEST_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="In one sentence" hint="Use names, as a note would: who owes, promised or is after what. The narrator is told it like any other note.">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={MAX_QUEST_TEXT} required autoFocus />
        </Field>
        {existing && <p className="fine">Taking it off the list keeps its note in memory. It only stops being a quest.</p>}
      </form>
    </Modal>
  );
}

function CloseForm({ quest, onSave, onClose }: { quest: Quest; onSave: (how: QuestEnd, note: string) => void; onClose: () => void }) {
  const [how, setHow] = useState<QuestEnd>("done");
  const [note, setNote] = useState("");
  return (
    <Modal
      title="Close a quest"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="quest-close-form">
            Close it
          </Button>
        </>
      }
    >
      <form
        id="quest-close-form"
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(how, note.trim());
        }}
      >
        <p>{quest.text}</p>
        <fieldset className="field">
          <legend className="field-label">How did it end?</legend>
          <label className="check">
            <input type="radio" name="how" checked={how === "done"} onChange={() => setHow("done")} />
            <span>Done</span>
          </label>
          <label className="check">
            <input type="radio" name="how" checked={how === "failed"} onChange={() => setHow("failed")} />
            <span>{QUEST_FAILED_LABEL[quest.kind]}</span>
          </label>
        </fieldset>
        <Field label="How it ended, in a line" hint="Optional. Its note in memory is marked as no longer true, with this as the reason.">
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        </Field>
      </form>
    </Modal>
  );
}
