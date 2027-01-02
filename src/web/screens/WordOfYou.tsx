// Word of you: what the people in the scene could have heard of the player's
// character, what has got about, and what only those who were there know.
//
// Nothing here is decided by the screen. The server works it out from what
// the stories have shown (server/rules/wordof.ts), with no AI, and what is
// drawn is what the narrator is told or could be told. The one thing a
// player does here is hush a line up, or let it get about.

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { formatStoryTime } from "../../shared/time.ts";
import { travels, type WordHeard, type WordHow, type WordLine, type WordPerson, type WordView } from "../../shared/wordof.ts";
import type { HappeningSeen } from "../../shared/world.ts";
import { api, messageOf } from "../api.ts";
import { href, PageError } from "../App.tsx";
import { chapterWord } from "../atlas/chapters.ts";
import { Button, Loading, Notice } from "../ui.tsx";

const HOW: Record<WordHow, string> = {
  here: "It happened here",
  near: "Talk of this part of the world",
  tie: "Passed on by people they know",
  wide: "News from far away",
};

/** How someone in the scene stands with the player's character, in a line. */
function standing(p: WordPerson, you: string): string {
  if (p.last) {
    const when = p.last.when.trim() ? formatStoryTime(p.last.when) : "an earlier scene";
    const where = p.last.ownStory ? "" : `, in ${p.last.storyTitle || "another story"}`;
    return p.heard.length > 0 ? `Last met ${you}: ${when}${where}. Since then they have heard:` : `Last met ${you}: ${when}${where}. Nothing new has reached them since.`;
  }
  if (p.met === "unsure") return p.heard.length > 0 ? `They may well know ${you} already. They have heard:` : `They may well know ${you} already. Nothing more has reached them.`;
  return p.heard.length > 0 ? `No story has shown them meeting ${you} before this scene. They have heard:` : `No story has shown them meeting ${you} before this scene, and nothing ${you} has done has reached them.`;
}

/** `stamp` changes whenever the story does, and the page is worked out again. */
/** `bare` is the same on a character's own page, under the tab Reputation, without the page's own heading. */
export function WordOfYou({ worldId, storyId, stamp, bare }: { worldId: string; storyId: number; stamp: string; bare?: boolean }) {
  const [view, setView] = useState<WordView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setView(await api.word(worldId, storyId));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId, storyId]);

  useEffect(() => {
    void load();
  }, [load, stamp]);

  if (error) return bare ? <Notice>{error}</Notice> : <PageError message={error} onRetry={() => void load()} />;
  if (!view) {
    return bare ? (
      <Loading what="what people have heard" />
    ) : (
      <main className="page">
        <Loading what="what people have heard" />
      </main>
    );
  }

  async function turn(line: WordLine, seen: HappeningSeen): Promise<void> {
    setBusy(true);
    setProblem(null);
    try {
      setView(await api.setWordSeen(worldId, storyId, line.id, seen));
    } catch (err) {
      setProblem(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const you = view.playerName || "your character";

  const Frame = bare ? "div" : "main";
  return (
    <Frame className={bare ? "word-of" : "page"} data-page="word">
      {bare ? (
        <p className="muted">
          What the people in {you}'s way could have heard by now. It is worked out from what your stories have shown, and no AI is asked. Anything {you} could not know of yet is left out.
        </p>
      ) : (
        <div className="page-head">
          <div>
            <h1>{chapterWord("word")}</h1>
            <p>
              What the people in {you}'s way could have heard by now. It is worked out from what your stories have shown, and no AI is asked. What people make of what they hear is up to who they
              are. Anything {you} could not know of yet is left out.
            </p>
          </div>
        </div>
      )}
      {!view.on && (
        <Notice kind="info">
          The narrator is not told any of this now. You can switch it on in <a href={href.settings("word")}>Settings</a>, under Extras.
        </Notice>
      )}
      {problem && <Notice onDismiss={() => setProblem(null)}>{problem}</Notice>}

      <section className="section" data-word-part="here">
        <div className="section-head">
          <h3>Who is here</h3>
        </div>
        {view.here.length === 0 ? (
          <p className="fine">Nobody else is in the scene.</p>
        ) : (
          <ul className="memory-list">
            {view.here.map((p) => (
              <li key={p.id} className="card" data-word-person={p.name}>
                <p className="fact-text">{p.name}</p>
                <p className="fine">{standing(p, you)}</p>
                {p.heard.length > 0 && <Heard heard={p.heard.slice(0, FEW)} />}
                {p.heard.length > FEW && (
                  <details className="word-more" data-word-more>
                    <summary>{`And ${p.heard.length - FEW} older`}</summary>
                    <Heard heard={p.heard.slice(FEW)} />
                  </details>
                )}
                {p.firstHand > 0 && (
                  <p className="fine">{`They know ${p.firstHand === 1 ? "one thing" : `${p.firstHand} things`} on this page at first hand.`}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="section" data-word-part="about">
        <div className="section-head">
          <h3>What has got about</h3>
        </div>
        {view.about.length === 0 ? (
          <div className="empty">
            <p>Nothing {you} has done has got about yet. When a story shows something anyone could come to hear of, it is listed here.</p>
          </div>
        ) : (
          <ul className="memory-list">
            {view.about.map((l) => (
              <Line key={l.id} line={l} clock={view.clock} you={you}>
                <Button small disabled={busy} onClick={() => void turn(l, "witnessed")} title="From now on only those who were there know it.">
                  Hush it up
                </Button>
              </Line>
            ))}
          </ul>
        )}
      </section>

      <section className="section" data-word-part="quiet">
        <div className="section-head">
          <h3>What only those who were there know</h3>
        </div>
        {view.quiet.length === 0 ? (
          <p className="fine">Nothing here is being kept.</p>
        ) : (
          <ul className="memory-list">
            {view.quiet.map((l) => (
              <Line key={l.id} line={l} clock={view.clock} you={you}>
                <Button small disabled={busy} onClick={() => void turn(l, "open")} title="From now on people can come to hear of it.">
                  Let it get about
                </Button>
              </Line>
            ))}
          </ul>
        )}
      </section>

      {view.unnamed.length > 0 && (
        <section className="section" data-word-part="unnamed">
          <div className="section-head">
            <h3>Known to have happened, without {you}'s name on it</h3>
          </div>
          <ul className="memory-list">
            {view.unnamed.map((l) => (
              <li key={l.id} className="card" data-word-line={l.id}>
                <p className="fact-text">{l.what}</p>
                <div className="fact-meta">
                  {l.where}. {formatStoryTime(l.when)}.
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {view.allNear && (
        <p className="fine" data-all-near>
          No place in this world has its part of the world written down, so every place counts as near every other. It can be written on{" "}
          <a href={href.world(worldId, "places")}>the world's Places page</a>.
        </p>
      )}
      <p className="fine">
        Hushing something up, or letting it get about, holds for every story in this world. Whoever has already been told of it in a story still knows. Everything that has happened in the world, with
        a way to add to it by hand, is under <a href={href.world(worldId, "happened")}>History</a>.
      </p>
    </Frame>
  );
}

/** How much of what has reached one person is shown before the rest is folded away: in a long story it is a great deal, and the same for everyone in the scene. */
const FEW = 5;

function Heard({ heard }: { heard: readonly WordHeard[] }) {
  return (
    <ul className="word-heard">
      {heard.map((h) => (
        <li key={h.id}>
          {h.what} <span className="fine">{HOW[h.how]}.</span>
        </li>
      ))}
    </ul>
  );
}

function Line({ line, clock, you, children }: { line: WordLine; clock: string; you: string; children: ReactNode }) {
  // A big change of this story is so here at once. The others are asked before it is so in them.
  const elsewhere = line.held && line.storyTitle !== "";
  const far = elsewhere ? "It is a big change, and has not been let through outside its own story, so nobody here has heard of it." : travels(line, clock, you);
  return (
    <li className="card" data-word-line={line.id}>
      <p className="fact-text">{line.what}</p>
      <div className="fact-meta">
        {line.where}. {formatStoryTime(line.when)}.{line.storyTitle && ` From ${line.storyTitle}.`}
      </div>
      {far && <p className="fine">{far}</p>}
      <p className="fine">{line.knownBy.length > 0 ? `Known at first hand to ${line.knownBy.join(", ")}.` : "Nobody else is on record as having been there."}</p>
      <div className="fact-actions">{children}</div>
    </li>
  );
}
