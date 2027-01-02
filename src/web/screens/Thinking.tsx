// Settings, Advanced: the marks an AI puts round its thinking when it writes
// the thinking into the reply itself. Whether the thinking is shown is a row
// under Writing, how hard the narrator thinks is its effort in the table under
// AI, and whether a model is asked to think at all is one of its settings
// (AiSwitches.tsx).

import { useState } from "react";
import { MARK_MAX } from "../../shared/thinking.ts";
import { api } from "../api.ts";
import { useApp } from "../App.tsx";
import { Field } from "../ui.tsx";
import { useFail } from "./SettingsRows.tsx";

export function ThinkingMarks() {
  const { app, setApp } = useApp();
  const fail = useFail();
  const t = app.thinking;
  const [start, setStart] = useState(t.start);
  const [end, setEnd] = useState(t.end);

  // Claude hands its thinking over apart from the reply, so there is nothing to tell apart.
  if (t.kind === "anthropic") {
    return <p className="muted">The narrator's AI hands its thinking over apart from the reply, so it needs no marks. They matter for an AI that writes both into one text.</p>;
  }

  function save(change: { start?: string; end?: string }): void {
    api
      .setThinking(change)
      .then((next) => {
        setApp(next);
        // Only a mark that was itself saved is put back in its box: the answer to another change must not take away one still being typed.
        if (change.start !== undefined) setStart(next.thinking.start);
        if (change.end !== undefined) setEnd(next.thinking.end);
      })
      .catch(fail);
  }

  return (
    <div className="form-two" data-thinking-marks>
      <Field label="Thinking begins with" hint="Some AIs write their thinking into the reply. What stands between these two marks at the start of a reply is kept out of the story.">
        <input value={start} maxLength={MARK_MAX} spellCheck={false} onChange={(e) => setStart(e.target.value)} onBlur={() => start !== t.start && save({ start })} />
      </Field>
      <Field label="and ends with" hint="Leave a box empty to go back to the usual mark.">
        <input value={end} maxLength={MARK_MAX} spellCheck={false} onChange={(e) => setEnd(e.target.value)} onBlur={() => end !== t.end && save({ end })} />
      </Field>
    </div>
  );
}
