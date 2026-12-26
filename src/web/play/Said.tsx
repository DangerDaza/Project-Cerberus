// What a screen reader is told as a reply is written (Settings, Comfort; off
// until switched on).
//
// A reply arrives a few words at a time. Read out as it arrives it comes in
// broken pieces, so nothing here follows the words. One line, out of sight
// and there from the start, says that the narrator is writing and then that
// the reply is finished (or was stopped, or failed), and, where that was
// chosen, the finished reply after it. The keyboard stays where it was.

import { useEffect, useRef, useState } from "react";
import { SAID_WRITING, saidAtEnd, type ReplyEnd, type Say } from "../../shared/comfort.ts";
import type { LiveInfo, StoryMessage } from "../../shared/types.ts";

export function Said({
  say,
  messages,
  live,
  names,
}: {
  say: Exclude<Say, "nothing">;
  messages: readonly StoryMessage[];
  live: LiveInfo | null;
  /** The names a reply's paragraphs are split by, so "Name says:" is said as the page shows it. */
  names: readonly string[];
}) {
  const [words, setWords] = useState("");
  /** The reply that was being written when last looked at. */
  const writingId = useRef<number | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const tell = (text: string): void => {
      // Emptied first, so the same words twice running are said twice.
      setWords("");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setWords(text), 60);
    };
    const beingWritten = live?.messageId ?? messages.findLast((m) => m.role === "narrator" && m.variant?.status === "writing")?.id ?? null;
    if (beingWritten !== null) {
      if (writingId.current !== beingWritten) {
        writingId.current = beingWritten;
        tell(SAID_WRITING);
      }
      return;
    }
    if (writingId.current === null) return;
    // Written to its end: said once the saved reply is here, with the words it was saved with.
    const reply = messages.find((m) => m.id === writingId.current);
    const status = reply?.variant?.status;
    if (!reply || status === "writing") return;
    writingId.current = null;
    const end: ReplyEnd = status === "stopped" ? "stopped" : status === "failed" ? "failed" : "done";
    tell(saidAtEnd(say, end, reply.text, names));
  }, [live, messages, say, names]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-said="">
      {words}
    </div>
  );
}
