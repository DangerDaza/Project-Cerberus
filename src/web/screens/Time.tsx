// Time and cost: how long this story's replies took, and what was sent to the
// AI for them. Every number here was saved with the request it belongs to;
// this page only adds them up (shared/usage.ts) and draws them.
//
// It counts what keeps a count: the narrator's replies, the notes taken after
// a reply, a scene's account, and the helpers around a story (the scene tracker, the
// two heads, the pretend player, ideas, newcomers' cards). A helper has a line
// once it has asked for something. The page says what it counts and what it
// leaves out.

import { useCallback, useEffect, useState } from "react";
import { HELPER_JOBS, RECENT_REPLIES, sent, type HelperJob, type Spread, type StoryUsage, type UsageLine } from "../../shared/usage.ts";
import { api, messageOf } from "../api.ts";
import { PageError } from "../App.tsx";
import { count, dollars, seconds } from "../lib.ts";
import { Loading } from "../ui.tsx";

/** What each helper is called on the page. */
const HELPERS: Record<HelperJob, string> = {
  tracker: "The scene tracker",
  links: "Keeping the links",
  heads: "The two heads",
  pretend: "The pretend player",
  ideas: "Ideas for what to do next",
  mystery: "Thinking up a mystery",
  fights: "Talk and summaries in a fight",
  newcomers: "Newcomers' cards",
  pictures: "Describing scenes to draw",
  opponents: "Opponents from the story",
  rolls: "Which roll, attack or spell to make",
  dungeons: "What is told and said in a dungeon",
};

const plural = (n: number, one: string, many: string): string => `${count(n)} ${n === 1 ? one : many}`;

const spreadWords = (s: Spread | null): { middle: string; slowest: string; of: string } =>
  s === null ? { middle: "None yet", slowest: "", of: "" } : { middle: seconds(s.middle), slowest: seconds(s.slowest), of: count(s.count) };

/** What a line cost, as far as it is known. */
function costWords(line: UsageLine): string {
  if (line.requests === 0) return "";
  if (line.costUsd === 0 && line.unpriced > 0) return "Not known";
  return `About ${dollars(line.costUsd)}${line.unpriced > 0 ? `, and ${plural(line.unpriced, "request", "requests")} with no known price` : ""}`;
}

/**
 * `stamp` changes whenever the story does (a reply came, its notes were
 * taken), and the page counts again.
 */
export function Time({ worldId, storyId, stamp }: { worldId: string; storyId: number; stamp: string }) {
  const [usage, setUsage] = useState<StoryUsage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setUsage((await api.usage(worldId, storyId)).usage);
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId, storyId]);

  useEffect(() => {
    void load();
  }, [load, stamp]);

  if (error) return <PageError message={error} onRetry={() => void load()} />;
  if (!usage) {
    return (
      <main className="page">
        <Loading what="the count" />
      </main>
    );
  }

  const times: { what: string; spread: Spread | null }[] = [
    { what: "The first word of a reply", spread: usage.reply.firstText },
    { what: "A whole reply", spread: usage.reply.total },
    { what: "The notes after a reply", spread: usage.notes.total },
    { what: "A scene's account", spread: usage.scene.total },
    // The scene tracker reads every reply, so its time is worth a row once it has read one.
    ...(usage.tracker.total ? [{ what: "The scene tracker's reading of a reply", spread: usage.tracker.total }] : []),
  ];
  // A helper is listed once it has asked for something.
  const helpers = HELPER_JOBS.filter((job) => usage[job].requests > 0);
  const jobs: { what: string; line: UsageLine }[] = [
    { what: "The narrator's replies", line: usage.reply },
    { what: "Notes after replies", line: usage.notes },
    { what: "Scene accounts", line: usage.scene },
    ...helpers.map((job) => ({ what: HELPERS[job], line: usage[job] })),
    { what: "In all", line: usage.all },
  ];
  // The bars share one scale: the longest wait among the replies listed, with its notes.
  const longest = Math.max(1, ...usage.recent.map((r) => r.totalMs + (r.notesMs ?? 0)));
  const share = (ms: number): string => `${Math.max(0, Math.min(100, (ms / longest) * 100)).toFixed(1)}%`;

  return (
    <main className="page" data-page="time">
      <div className="page-head">
        <div>
          <h1>Time and cost</h1>
          <p>
            How long this story's replies took, and what was sent to the AI for them. Each number was saved with the request it belongs to. Replies you undid or had written
            again are counted too: they were asked for all the same.
          </p>
        </div>
      </div>

      {usage.all.requests === 0 ? (
        <div className="empty">
          <p>Nothing has been asked of an AI in this story yet.</p>
        </div>
      ) : (
        <>
          <section className="section">
            <div className="section-head">
              <h3>How long it takes</h3>
            </div>
            <div className="rule-table-wrap">
              <table className="rule-table" data-table="times">
                <thead>
                  <tr>
                    <th scope="col">What</th>
                    <th scope="col">The middle one</th>
                    <th scope="col">The slowest</th>
                    <th scope="col">Out of</th>
                  </tr>
                </thead>
                <tbody>
                  {times.map(({ what, spread }) => {
                    const w = spreadWords(spread);
                    return (
                      <tr key={what}>
                        <th scope="row">{what}</th>
                        <td>{w.middle}</td>
                        <td>{w.slowest}</td>
                        <td>{w.of}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="fine">
              Only what came back whole is timed: a reply you stopped was cut short, and one that failed never wrote. Notes are taken once the reply is on the page, and never
              hold the story up; neither does the scene tracker, which reads the reply at the same time.
            </p>
          </section>

          <section className="section">
            <div className="section-head">
              <h3>What was sent and written</h3>
            </div>
            <div className="rule-table-wrap">
              <table className="rule-table" data-table="tokens">
                <thead>
                  <tr>
                    <th scope="col">For</th>
                    <th scope="col">Requests</th>
                    <th scope="col">Sent in full</th>
                    <th scope="col">Re-read at the cheap rate</th>
                    <th scope="col">Stored to re-read</th>
                    <th scope="col">Written back</th>
                    <th scope="col">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map(({ what, line }) => (
                    <tr key={what}>
                      <th scope="row">{what}</th>
                      <td>
                        {count(line.requests)}
                        {line.failed > 0 && <small> ({count(line.failed)} stopped or failed)</small>}
                      </td>
                      <td>{count(line.tokens.inputTokens)}</td>
                      <td>{count(line.tokens.cacheReadTokens)}</td>
                      <td>{count(line.tokens.cacheWriteTokens)}</td>
                      <td>{count(line.tokens.outputTokens)}</td>
                      <td>{costWords(line)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="fine" data-reread>
              {usage.reread === null
                ? "No AI has said yet how much it was sent."
                : `Of the ${count(sent(usage.all.tokens))} tokens sent in all, ${Math.round(usage.reread * 100)}% were re-read at the cheap rate: the part of each request that was the same as the one before.`}{" "}
              Counts are in tokens, the pieces of words an AI reads and writes. Cost is worked out from each model's list price where Cerberus knows it; what you really pay depends
              on your plan.
            </p>
          </section>

          {usage.recent.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h3>{usage.recent.length < RECENT_REPLIES ? "Reply by reply" : `The last ${RECENT_REPLIES} replies`}</h3>
              </div>
              <ol className="time-bars" data-bars>
                {usage.recent.map((r, i) => (
                  <li key={`${r.at}:${i}`}>
                    <span className="time-bar" aria-hidden="true">
                      {r.firstTextMs !== null && <span className="time-bar-first" style={{ width: share(Math.min(r.firstTextMs, r.totalMs)) }} />}
                      <span className="time-bar-rest" style={{ width: share(r.totalMs - Math.min(r.firstTextMs ?? 0, r.totalMs)) }} />
                      {r.notesMs !== null && <span className="time-bar-notes" style={{ width: share(r.notesMs) }} />}
                    </span>
                    <span className="time-bar-words">
                      {seconds(r.totalMs)}
                      {r.firstTextMs !== null && <small> first word after {seconds(r.firstTextMs)}</small>}
                      {r.notesMs !== null && <small> then notes {seconds(r.notesMs)}</small>}
                    </span>
                  </li>
                ))}
              </ol>
              <p className="fine">Oldest first. Each bar is one reply: the wait for its first word, the rest of its writing, then the notes taken from it.</p>
            </section>
          )}

          <p className="fine" data-left-out>
            Counted here: the narrator's replies; the notes, with everything else that is read from a reply once it is written; scene accounts, with everything else that is done
            when a scene ends; and the scene tracker, the keeping of links, the two heads, the pretend player, ideas for what to do next, thinking up a mystery, talk and summaries in a fight, newcomers' cards, describing scenes to draw, opponents filled in from the story and which roll the story calls for, each on a line of its own once it has asked for
            something. Only replies, notes and scene accounts kept what they used from the start: a story begun before the rest learned to shows less for them than they used. Not
            counted: what belongs to no one story, such as fresh material written for a person, and reading aloud.
          </p>
        </>
      )}
    </main>
  );
}
