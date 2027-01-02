// Settings, AI: which AI, model and effort does each job. One table for all
// seven, so that nobody has to visit seven pages to see who does what.

import type { ReactNode } from "react";
import { EFFORTS } from "../../shared/choices.ts";
import type { ConnectionInfo, Effort } from "../../shared/types.ts";
import { href, useApp } from "../App.tsx";
import { Notice } from "../ui.tsx";
import { ModelField, useModels } from "./ModelField.tsx";
import { useJobs, type Saved } from "./SettingsRows.tsx";

/** What every job has, whatever else it keeps. */
interface Job {
  connectionId: number | null;
  model: string;
  effort: Effort;
}

/** An effort in a word or two: the table has no room for more, and what each costs is said under it. */
const effortWord = (value: Effort, label: string): string => (value === "default" ? "Model's default" : label.split(":")[0]!);

/** The model a connection uses when none is named. */
const ownModel = (c: ConnectionInfo | undefined): string => c?.defaultModel || (c?.kind === "anthropic" ? "claude-opus-5-6" : c?.kind === "standin" ? "stand-in" : "");

function JobLine<J extends Job>({
  id,
  name,
  does,
  saved,
  same,
  sameId,
  shared,
  every,
  note,
}: {
  id: string;
  name: string;
  /** What the job is, in a few words. */
  does: string;
  saved: Saved<J>;
  /** What choosing no AI means: "The narrator's". Null for the narrator, who has to have one. */
  same: string | null;
  /** The connection that is used when none is chosen. */
  sameId: number | null;
  /** The model that is used when none is named, where the job shares another's connection. Empty where the connection's own is. */
  shared: (now: J, usedId: number | null) => string;
  every?: boolean;
  /** Something to know about it as things stand: that it is switched off, and where. */
  note?: ReactNode;
}) {
  const { app } = useApp();
  const { now, save } = saved;
  const usedId = now.connectionId ?? sameId;
  const models = useModels(usedId);
  const usual = shared(now, usedId) || ownModel(app.connections.find((c) => c.id === usedId));
  return (
    <tr role="row" data-job={id}>
      <th role="rowheader">
        <span className="job-name">
          {name}
          {every && <span className="badge">Every world</span>}
        </span>
        <span className="job-does">{does}</span>
        {note && <span className="job-note">{note}</span>}
      </th>
      <td role="cell" data-label="AI">
        <select aria-label={`${name}: AI`} value={now.connectionId ?? ""} onChange={(e) => save({ connectionId: e.target.value === "" ? null : Number(e.target.value), model: "" } as Partial<J>)}>
          {same === null ? now.connectionId === null && <option value="">Choose a connection</option> : <option value="">{same}</option>}
          {app.connections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </td>
      <td role="cell" data-label="Model">
        <ModelField label={`${name}: model`} bare value={now.model} models={models} usual={usual} onPick={(model) => save({ model } as Partial<J>)} />
      </td>
      <td role="cell" data-label="Effort">
        <select aria-label={`${name}: effort`} value={now.effort} onChange={(e) => save({ effort: e.target.value as Effort } as Partial<J>)}>
          {EFFORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {effortWord(value, label)}
            </option>
          ))}
        </select>
      </td>
    </tr>
  );
}

export function JobsTable() {
  const { app } = useApp();
  const jobs = useJobs();
  const settings = href.settings();
  const narratorId = app.narrator.connectionId;
  const notesId = app.noteTaker.connectionId ?? narratorId;
  /** The narrator's model, for a job that shares the narrator's connection. */
  const narrators = (_: Job, usedId: number | null): string => (usedId === narratorId ? app.narrator.model : "");
  const t = app.thinking;
  const headsOff = !app.heads.on;

  if (app.connections.length === 0) {
    return <p className="muted">Connect an AI above, and it is given every job. You can then give any job another.</p>;
  }

  return (
    <>
      <div className="jobs-room">
        <table className="jobs" role="table" data-jobs>
          {/* The roles are said outright: a narrow screen lays the table out as blocks, and it is still read as a table. */}
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader">Job</th>
              <th role="columnheader">AI</th>
              <th role="columnheader">Model</th>
              <th role="columnheader">Effort</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            <JobLine id="narrator" name="Narrator" does="Writes the story." saved={jobs.narrator} same={null} sameId={null} shared={() => ""} note={narratorId === null ? "No AI is chosen, so nothing can be written." : undefined} />
            <JobLine
              id="notes"
              name="Memory"
              does="Takes notes after each reply. A small model is often enough."
              saved={jobs.noteTaker}
              same="The narrator's"
              sameId={narratorId}
              shared={narrators}
              note={!app.noteTaker.enabled && <Off where="Memory" to={`${settings}/notes`} />}
            />
            <JobLine
              id="tracker"
              name="Scene tracker"
              does="Keeps the time, the place and who is here."
              saved={jobs.tracker}
              same="Memory's"
              sameId={notesId}
              shared={(now) => (now.connectionId === null ? app.noteTaker.model || (notesId === narratorId ? app.narrator.model : "") : "")}
              note={!app.tracker.enabled && <Off where="Memory" to={`${settings}/tracker`} />}
            />
            <JobLine
              id="evil"
              name="Evil"
              does="Thinks up trouble."
              saved={jobs.evil}
              same="The narrator's"
              sameId={narratorId}
              shared={narrators}
              note={(headsOff || !app.evil.enabled) && <Off where="Evil and Chaos" to={`${settings}/heads`} />}
            />
            <JobLine
              id="chaos"
              name="Chaos"
              does="Thinks up luck, good and bad."
              saved={jobs.chaos}
              same="The narrator's"
              sameId={narratorId}
              shared={narrators}
              note={(headsOff || !app.chaos.enabled) && <Off where="Evil and Chaos" to={`${settings}/heads`} />}
            />
            <JobLine
              id="pretend"
              name="Suggestions"
              does="Writes ideas for what to do next, and plays the second story."
              saved={jobs.pretend}
              same="The narrator's"
              sameId={narratorId}
              shared={narrators}
              note={!app.ideas && !app.pretend.enabled && <Off where="Extras" to={`${settings}/ideas`} />}
            />
            <JobLine id="sibyl" name="Sibyl the helper" does="Makes things in a world when you ask her." saved={jobs.sibyl} same="The narrator's" sameId={narratorId} shared={narrators} every />
          </tbody>
        </table>
      </div>
      {t.kind === "anthropic" && t.leftAlone === "rests" && t.ask !== "adaptive" && (
        <Notice>
          The narrator is not thinking before it writes: left alone, {t.model} does not think at all. To change that, open <a href={`${settings}/switches`}>Model settings</a> under Advanced and set the
          narrator's Thinking to "Ask for it".
        </Notice>
      )}
      <p className="fine">
        Effort is how hard a Claude model thinks before it answers. More means fewer slips, a longer wait and a higher cost, and Low is usually enough for Memory and the scene tracker. Another AI is sent
        it only once that is ticked for the job in <a href={`${settings}/switches`}>Model settings</a>, under Advanced. Changes are saved as you make them and apply from the next reply.
      </p>
    </>
  );
}

/** A job that is doing nothing now, with the way to its switch. */
function Off({ where, to }: { where: string; to: string }) {
  return (
    <>
      Switched off under <a href={to}>{where}</a>.
    </>
  );
}
