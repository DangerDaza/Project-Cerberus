// At this hour: where the people of a world would be at the hour a story has
// come to, by the days written for them. The same sums the narrator is told
// from, so what is read here is what can be counted on in the story. Only a
// death that no word has come of yet is not given away here.
//
// It is habit and not fact, and the page says so. "The world now" is the page
// for where the stories have last shown people.

import { useCallback, useEffect, useState } from "react";
import { momentWords, whereWords, type HourPerson, type HourView } from "../../shared/days.ts";
import { formatStoryTime } from "../../shared/time.ts";
import { api, messageOf } from "../api.ts";
import { href, PageError } from "../App.tsx";
import { Loading, Notice } from "../ui.tsx";
import { capital, lineWords, listed } from "./words.ts";

/** What comes after: "Until 6:00 pm, then The Gull, at the corner table." */
function after(p: HourPerson, clock: string): string {
  if (!p.next) return "";
  const then = p.next.line ? whereWords(p.next.line) : "";
  const when = momentWords(p.next.at, clock);
  if (!p.line) return then ? `From ${when}: ${then}.` : "";
  return `Until ${when}${then ? `, then ${then}` : ""}.`;
}

/** One person. Where their day has them at the scene's own place its name is not said again, only what they would be at. */
function Row({ p, clock, placed = false }: { p: HourPerson; clock: string; placed?: boolean }) {
  const bits = [
    p.present ? (p.line && !p.here ? "In the scene, away from where their day has them." : "In the scene.") : "",
    p.left ? "They have left this scene, so nothing is said about them in it." : "",
    p.busyIn ? `They are in the middle of ${p.busyIn} at about this hour, so their day is not counted on.` : "",
    after(p, clock),
  ].filter(Boolean);
  return (
    <li className="card" data-hour-person={p.name}>
      <p className="fact-text">{p.name}</p>
      <p>{!p.line ? "Nothing is written for this hour." : placed && p.here && p.line.doing ? capital(p.line.doing) : lineWords(p.line)}</p>
      {bits.length > 0 && <p className="fine">{bits.join(" ")}</p>}
    </li>
  );
}

export function Hour({
  worldId,
  storyId,
  stamp,
  inset,
  storyTitle,
}: {
  worldId: string;
  storyId: number;
  /** Changes whenever the story does, so the page is worked out again. */
  stamp: string;
  /** It stands at the top of the Schedules page and is not a page of its own. */
  inset?: boolean;
  /** Said when the story is not the one that is open: the one played last. */
  storyTitle?: string | undefined;
}) {
  const [view, setView] = useState<HourView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setView(await api.hour(worldId, storyId));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId, storyId]);

  useEffect(() => {
    void load();
  }, [load, stamp]);

  if (error) return inset ? <Notice>{error}</Notice> : <PageError message={error} onRetry={() => void load()} />;
  if (!view) {
    return inset ? (
      <Loading what="this hour" />
    ) : (
      <main className="page">
        <Loading what="this hour" />
      </main>
    );
  }
  const Page = inset ? "div" : "main";

  const here = view.people.filter((p) => p.here || p.present);
  const away = view.people.filter((p) => !p.here && !p.present && p.line);
  const free = view.people.filter((p) => !p.here && !p.present && !p.line);
  const daysPage = <a href={href.world(worldId, "days")}>Schedules</a>;

  return (
    <Page className={inset ? "hour-inset" : "page"} data-page="hour">
      <div className={inset ? "section" : "page-head"}>
        <div>
          {inset ? <h2>At this hour</h2> : <h1>At this hour</h1>}
          <p className={inset ? "muted" : undefined}>
            {storyTitle ? `In “${storyTitle}”, the story played last. ` : ""}
            {view.tells ? `${formatStoryTime(view.clock)}. ` : ""}Where people would be by the days written for them, if nothing had happened. The narrator is told what bears on the scene, as habit
            and not as fact: what the story shows always wins.
          </p>
        </div>
      </div>
      {!view.on && !inset && (
        <Notice kind="info">
          The narrator is not told any of this now. You can switch it on in <a href={href.settings("days")}>Settings</a>, under Extras.
        </Notice>
      )}
      {!view.tells ? (
        <Notice kind="info">
          This story's clock has no hour to go by{view.clock ? `: it reads “${view.clock}”` : ""}. Give the scene a date and a time on the page Who is here, and this page can say who would be where.
        </Notice>
      ) : view.people.length === 0 ? (
        <div className="empty">
          <p>Nobody here has a day written yet. {inset ? "They are written below." : <>They are written under {daysPage}.</>}</p>
        </div>
      ) : (
        <>
          <section className="section" data-hour="here">
            <div className="section-head">
              <h3>{view.place.trim() || "Here"}</h3>
            </div>
            {view.empty && (
              <p className="fine" data-hour-empty>
                Nobody's day has them here at this hour. The next is {view.empty.name}, from {momentWords(view.empty.at, view.clock)}
                {view.empty.line.doing ? `: ${view.empty.line.doing}` : ""}.
              </p>
            )}
            {here.length > 0 ? (
              <ul className="memory-list">
                {here.map((p) => (
                  <Row key={p.id} p={p} clock={view.clock} placed />
                ))}
              </ul>
            ) : (
              !view.empty && <p className="fine">Nobody's day ever has them here.</p>
            )}
          </section>
          {away.length > 0 && (
            <section className="section" data-hour="away">
              <div className="section-head">
                <h3>Elsewhere</h3>
              </div>
              <ul className="memory-list">
                {away.map((p) => (
                  <Row key={p.id} p={p} clock={view.clock} />
                ))}
              </ul>
            </section>
          )}
          {free.length > 0 && (
            <section className="section" data-hour="free">
              <div className="section-head">
                <h3>Their own time</h3>
              </div>
              <ul className="memory-list">
                {free.map((p) => (
                  <Row key={p.id} p={p} clock={view.clock} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {view.tells && view.people.length > 0 && (
        <p className="fine">
          {view.paused.length > 0 && `Not keeping to their day for now: ${listed(view.paused)}. `}
          {view.gone.length > 0 && `Left alone, because the world's record says they are dead: ${listed(view.gone.map((g) => g.name))}. `}
          {view.without.length > 0 && `With no day written: ${listed(view.without)}. `}
          Days are written and changed under {daysPage}.
        </p>
      )}
    </Page>
  );
}
