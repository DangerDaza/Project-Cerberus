// What you have heard: everything someone told your character in one story,
// under the name of whoever said it. It is their word, not a fact.
//
// Each thing said can be read once, as it is said: the app rolls a die you
// never see and tells you only how the person seemed. It reads the person,
// not the thing: someone repeating a false rumour in good faith seems sincere.

import { useCallback, useEffect, useState } from "react";
import type { HeardLine, InsightRead } from "../../shared/rules.ts";
import type { PlayState } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { PageError } from "../App.tsx";
import { formatStoryTime } from "../../shared/time.ts";
import { Button, Loading, Notice } from "../ui.tsx";

const READ_LABEL: Record<InsightRead, string> = {
  sincere: "Seems to believe it",
  hiding: "Is keeping something back",
  unclear: "Could not be read",
};

/**
 * `of` makes it one speaker's, on their own page: what they told your character, with the button that reads them.
 * `mine` is everything your character was told, by anyone, on your character's own page.
 */
export function Heard({ worldId, storyId, of, mine, storyTitle, quiet }: { worldId: string; storyId: number; of?: { id: number; name: string }; mine?: boolean; storyTitle?: string; quiet?: boolean }) {
  const inset = of !== undefined || mine === true;
  const [state, setState] = useState<PlayState | null>(null);
  const [heard, setHeard] = useState<HeardLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, h] = await Promise.all([api.story(worldId, storyId), api.heard(worldId, storyId)]);
      setState(s);
      setHeard(h.heard);
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId, storyId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return inset ? <Notice>{error}</Notice> : <PageError message={error} onRetry={() => void load()} />;
  }
  if (!state || !heard) {
    return inset ? (
      quiet ? null : <Loading what="what you have heard" />
    ) : (
      <main className="page">
        <Loading what="what you have heard" />
      </main>
    );
  }

  async function read(factId: number): Promise<void> {
    setBusy(factId);
    setProblem(null);
    try {
      setHeard((await api.insight(worldId, storyId, factId)).heard);
    } catch (err) {
      setProblem(messageOf(err));
    } finally {
      setBusy(null);
    }
  }

  const player = state.people.find((p) => p.id === state.story.playerId)?.name ?? "your character";
  const nameOf = (id: number): string => state.people.find((p) => p.id === id)?.name ?? "Someone";
  // Newest first, under whoever said it.
  const speakers = [...new Set([...heard].reverse().map((l) => l.saidById))].filter((id) => !of || id === of.id);
  if (inset && quiet && speakers.length === 0) return null;
  const Frame = inset ? "div" : "main";

  return (
    <>
      <Frame className={inset ? "heard-of" : "page"} data-heard-of={of?.name} data-heard-mine={mine || undefined}>
        {!inset && (
          <div className="page-head">
            <div>
              <h1>What you have heard</h1>
              <p>
                Everything someone told {player} in this story. It is their word, not a fact. You can read a person once, as they say it, while they are still in the scene: the app rolls, and tells
                you only how they seemed. It cannot tell you whether the thing is so.
              </p>
            </div>
          </div>
        )}
        {problem && <Notice onDismiss={() => setProblem(null)}>{problem}</Notice>}
        {speakers.length === 0 ? (
          <div className="empty">
            <p>{of ? `${of.name} has told ${player} nothing yet that the notes kept as their word.` : `Nobody has told ${player} anything yet that the notes kept as their word.`}</p>
          </div>
        ) : (
          speakers.map((id) => (
            <section key={id} className="section" data-speaker={nameOf(id)}>
              <div className="section-head">
                {of ? storyTitle && <h4>In “{storyTitle}”</h4> : mine ? <h4>{storyTitle ? `${nameOf(id)}, in “${storyTitle}”` : nameOf(id)}</h4> : <h3>{nameOf(id)}</h3>}
              </div>
              <ul className="memory-list">
                {[...heard]
                  .reverse()
                  .filter((l) => l.saidById === id)
                  .map((l) => (
                    <li key={l.factId} className="card fact" data-heard={l.factId}>
                      {/* Their own words lead when the story has them, with what they amount to beneath.
                          Otherwise what was said leads, and the words of the story it was read from follow. */}
                      <div className="fact-top">
                        <p className="fact-text" data-said>
                          {l.spoken ? `“${l.quote}”` : l.claim}
                        </p>
                        <div className="fact-badges">
                          {l.read !== null && <span className={l.read === "hiding" ? "badge badge-warn" : "badge"}>{READ_LABEL[l.read]}</span>}
                        </div>
                      </div>
                      {l.spoken && <p className="heard-claim">{l.claim}</p>}
                      <div className="fact-meta">
                        Scene {l.sceneSeq}
                        {l.since ? `, ${formatStoryTime(l.since) || l.since}` : ""}
                      </div>
                      {!l.spoken && l.quote && <blockquote className="fact-quote">{l.quote}</blockquote>}
                      <div className="fact-actions">
                        {l.canRead ? (
                          <Button small onClick={() => void read(l.factId)} disabled={busy !== null}>
                            Read {nameOf(id)}
                          </Button>
                        ) : (
                          l.read === null && <span className="fine">The moment to read them has passed.</span>
                        )}
                      </div>
                    </li>
                  ))}
              </ul>
            </section>
          ))
        )}
      </Frame>
    </>
  );
}
