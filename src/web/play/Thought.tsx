// What the narrator thought before one reply. It is fetched when it is opened,
// so a long story carries none of it about.

import { useEffect, useState } from "react";
import { api, messageOf } from "../api.ts";

export function ThoughtView({
  worldId,
  storyId,
  messageId,
  versionId,
  live,
}: {
  worldId: string;
  storyId: number;
  messageId: number;
  versionId: number | null;
  /** What was thought so far while the reply is being written, otherwise null. */
  live: string | null;
}) {
  const [kept, setKept] = useState<{ versionId: number; text: string } | null>(null);
  const writing = live !== null;
  useEffect(() => {
    if (writing || versionId === null) return;
    let gone = false;
    api
      .thinking(worldId, storyId, messageId, versionId)
      .then((got) => !gone && setKept({ versionId, text: got.text || "No thinking was kept for this reply." }))
      .catch((err: unknown) => !gone && setKept({ versionId, text: messageOf(err) }));
    return () => {
      gone = true;
    };
  }, [writing, worldId, storyId, messageId, versionId]);

  const text = writing ? live : kept?.versionId === versionId ? kept?.text : "";
  if (!text) return null;
  return (
    <div className="thought" role="group" aria-label="What the narrator thought" tabIndex={0} data-thought>
      {text}
    </div>
  );
}
