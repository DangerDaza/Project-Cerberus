// Where you left off: a few quiet lines over the line you write on, when a
// story is opened after hours away. Everything in them is kept already and
// shown on a page of its own; nothing is written for the occasion.

import { useEffect, useRef, useState } from "react";
import type { LeftOff, StoryMessage } from "../../shared/types.ts";
import { Button } from "../ui.tsx";
import { awayWords, cutTo, lastOwnLine, MOST_ACCOUNT } from "./leftoff.ts";

/** Hide is remembered for this visit to the app, for the place the story then stood. */
const keyOf = (worldId: string, storyId: number): string => `cerberus:leftoff:${worldId}:${storyId}`;

const hiddenFor = (key: string): string | null => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};

export function LeftOffLines({
  leftOff,
  messages,
  worldId,
  storyId,
  memoryTo,
  questsTo,
}: {
  leftOff: LeftOff;
  messages: readonly StoryMessage[];
  worldId: string;
  storyId: number;
  memoryTo: string;
  questsTo: string;
}) {
  const key = keyOf(worldId, storyId);
  // The lines are for the moment the story is opened, or looked at again
  // after the page was put away: not for every moment, so they never come up by
  // themselves while you sit thinking, and they go as soon as the story moves.
  const latest = useRef(leftOff.at);
  latest.current = leftOff.at;
  const [seen, setSeen] = useState(() => ({ opened: Date.now(), at: leftOff.at }));
  const [hidden, setHidden] = useState<string | null>(() => hiddenFor(key));
  useEffect(() => {
    const back = (): void => {
      if (document.visibilityState === "visible") setSeen({ opened: Date.now(), at: latest.current });
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  const away = leftOff.at === seen.at ? awayWords(leftOff.at, seen.opened) : null;
  if (!away || hidden === leftOff.at) return null;

  const own = lastOwnLine(messages);
  const account = leftOff.before ? cutTo(leftOff.before.text, MOST_ACCOUNT) : "";
  const cut = leftOff.before !== null && account.length < leftOff.before.text.trim().replace(/\s+/g, " ").length;
  return (
    <section className="leftoff" aria-label="Where you left off" data-left-off>
      <p className="leftoff-when">You were last here {away}.</p>
      {leftOff.before && (
        <p>
          <span className="leftoff-word">The scene before this one{leftOff.before.place ? ` (${leftOff.before.place})` : ""}:</span> {account}{" "}
          {cut && <a href={memoryTo}>The rest is in Memory.</a>}
        </p>
      )}
      {own && (
        <p>
          <span className="leftoff-word">Your last line:</span> “{own}”
        </p>
      )}
      {leftOff.quests.length > 0 && (
        <>
          <p className="leftoff-word">Still open:</p>
          <ul className="leftoff-list">
            {leftOff.quests.map((q, i) => (
              <li key={i}>{cutTo(q, 200)}</li>
            ))}
          </ul>
          {leftOff.moreQuests > 0 && (
            <p>
              <a href={questsTo}>{leftOff.moreQuests === 1 ? "And one more." : `And ${leftOff.moreQuests} more.`}</a>
            </p>
          )}
        </>
      )}
      <Button
        look="quiet"
        small
        onClick={() => {
          try {
            sessionStorage.setItem(key, leftOff.at);
          } catch {
            // Kept for this page only, then.
          }
          setHidden(leftOff.at);
        }}
      >
        Hide
      </Button>
    </section>
  );
}
