// Find in the story: every line that has the words you type, the newest first.
// Pressing one goes back to the story with that line in the window and the
// words marked in it.

import { useDeferredValue, useMemo, useState } from "react";
import { findInStory, MOST, SHORTEST, type Found } from "../../shared/find.ts";
import type { PlayState } from "../../shared/types.ts";
import { count } from "../lib.ts";
import { Field } from "../ui.tsx";

/** What was last looked for in each story, so that coming back from a line found shows the list again. */
const kept = new Map<string, string>();

function where(line: Found): string {
  const who = line.role === "player" ? `${line.who ?? "You"} (you)` : (line.who ?? (line.role === "event" ? "Something that happened" : "The narrator"));
  const back = line.back === 0 ? "" : `, ${count(line.back)} ${line.back === 1 ? "reply" : "replies"} back`;
  return `${who}, scene ${line.scene}${back}${line.times > 1 ? `, ${count(line.times)} times in this line` : ""}`;
}

export function Find({
  worldId,
  storyId,
  state,
  onShow,
}: {
  worldId: string;
  storyId: number;
  state: PlayState;
  /** Go to the story with this line in the window. */
  onShow: (messageId: number, query: string) => void;
}) {
  const key = `${worldId}/${storyId}`;
  const [query, setQuery] = useState(() => kept.get(key) ?? "");
  // The list is worked out a moment behind the typing, so a long story never holds a letter back.
  const looked = useDeferredValue(query);
  const knownNames = useMemo(() => state.people.map((p) => p.name), [state.people]);
  const playerName = state.people.find((p) => p.id === state.story.playerId)?.name ?? "You";
  const found = useMemo(() => findInStory(state.messages, looked, { knownNames, playerName }), [state.messages, looked, knownNames, playerName]);
  const typed = looked.trim();

  return (
    <main className="page" aria-labelledby="page-title">
      <div className="page-head">
        <div>
          <h1 id="page-title">Find in the story</h1>
          <p>
            Type a word, a name or a few words in a row. Every line of this story that has them is listed, the newest first. Press one to read it where
            it stands.
          </p>
        </div>
      </div>
      <section className="section">
        <Field label="Find">
          <input
            type="search"
            value={query}
            maxLength={200}
            autoFocus
            onChange={(e) => {
              setQuery(e.target.value);
              kept.set(key, e.target.value);
            }}
          />
        </Field>
        <div aria-live="polite">
          {typed.length > 0 && !found && <p className="muted">Type at least {SHORTEST} letters.</p>}
          {found && found.total === 0 && <p className="muted">No line of this story has that.</p>}
          {found && found.total > 0 && (
            <p className="muted found-count">
              {found.total === 1 ? "One line has it." : `${count(found.total)} lines have it.`}
              {found.total > found.lines.length && ` The newest ${MOST} are listed. Another word would narrow it down.`}
            </p>
          )}
        </div>
        {found && found.lines.length > 0 && (
          <div className="card-list found-lines">
            {found.lines.map((line) => (
              <button key={line.id} type="button" className="list-row" onClick={() => onShow(line.id, typed)}>
                <span className="list-row-main">
                  <span className="list-row-title found-words">
                    {line.before}
                    <mark>{line.hit}</mark>
                    {line.after}
                  </span>
                  <span className="list-row-sub">{where(line)}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
