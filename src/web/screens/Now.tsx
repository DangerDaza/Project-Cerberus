// The world now: the tracker's world view.
//
// One page for where everything stands. The scene first, then the places
// close by, then the rest of the world, each with whoever was last seen
// there and what has happened there lately. After that the plots that are
// moving, and the news that has reached this story.
//
// It is what whoever plays may know, not what their character knows: where
// someone was last seen is where a story of this world last showed them.
// Nothing sealed is on it. A story the app plays by itself is not looked at,
// and a plot shows how far along it is, never what it will do next.

import { useCallback, useEffect, useState } from "react";
import { formatStoryTime } from "../../shared/time.ts";
import { ownKey, type PlaceNow, type Sighting, type WorldNow } from "../../shared/tracker.ts";
import type { PlotState } from "../../shared/world.ts";
import { api, messageOf } from "../api.ts";
import { href, PageError } from "../App.tsx";
import { chapterWord } from "../atlas/chapters.ts";
import { Loading } from "../ui.tsx";
import { Past } from "./Past.tsx";

const PLOT_WORD: Record<PlotState, string> = {
  moving: "Moving",
  waiting: "Waiting for your answer",
  stopped: "Stopped",
  done: "Played out",
};

function when(storyTime: string): string {
  return storyTime.trim() ? formatStoryTime(storyTime) : "";
}

/** One person and where a story last showed them. */
function SeenLine({ s, withPlace }: { s: Sighting; withPlace?: boolean }) {
  const bits = [withPlace && s.place.trim() ? s.place : "", s.there ? "there now" : when(s.when) ? `last seen ${when(s.when)}` : "", s.story ? `in ${s.story}` : ""].filter(Boolean);
  return (
    <li data-seen={s.name}>
      <span className="now-name">{s.name}</span>
      {bits.length > 0 && <span className="fine"> {bits.join(", ")}</span>}
      {s.doing && <span className="now-doing"> {s.doing}</span>}
    </li>
  );
}

function PlaceBlock({ p, here }: { p: PlaceNow; here: boolean }) {
  return (
    <li className="now-place" data-place={p.name}>
      <div className="now-place-name">
        {p.name}
        {here && <span className="fine"> where the story is</span>}
      </div>
      {p.state && (
        <p className="now-state" data-place-state>
          {p.state}
        </p>
      )}
      {p.people.length > 0 && (
        <ul className="now-people">
          {p.people.map((s) => (
            <SeenLine key={s.personId} s={s} />
          ))}
        </ul>
      )}
      {p.lately.map((l, i) => (
        <p key={i} className="now-lately">
          {l.what} <span className="fine">{when(l.when)}</span>
        </p>
      ))}
    </li>
  );
}

export function Now({
  worldId,
  storyId,
  stamp,
  onShow,
}: {
  worldId: string;
  storyId: number;
  /** Changes whenever the story does, so the page is fetched again. */
  stamp: string;
  /** Go to the story with this line in the window. */
  onShow: (messageId: number, query: string) => void;
}) {
  const [view, setView] = useState<WorldNow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setView(await api.worldNow(worldId, storyId));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId, storyId]);

  useEffect(() => {
    void load();
  }, [load, stamp]);

  if (error) return <PageError message={error} onRetry={() => void load()} />;
  if (!view) {
    return (
      <main className="page">
        <Loading what="the world" />
      </main>
    );
  }

  const { here } = view;
  const present = here.people.filter((p) => p.present);
  const gone = here.people.filter((p) => !p.present);
  const known = (p: PlaceNow): boolean => p.people.length > 0 || p.lately.length > 0 || p.state !== "";
  // The place the story is in is the section "Here". It is listed again only for what has happened there lately.
  const isHere = (p: PlaceNow): boolean => Boolean(here.place.trim()) && p.name.trim().toLowerCase() === here.place.trim().toLowerCase();
  const near = view.near.filter((p) => (isHere(p) ? p.lately.length > 0 : known(p)));
  const far = view.far.filter(known);
  const quiet = [...view.near, ...view.far].filter((p) => !known(p) && !isHere(p)).map((p) => p.name);
  const sceneOwn = here.fields.filter((f) => f.about === "scene" && here.own[ownKey(f.id)]?.text.trim());

  return (
    <main className="page" aria-labelledby="page-title" data-world-now>
      <div className="page-head">
        <div>
          <h1 id="page-title">{chapterWord("now")}</h1>
          <p>
            Where everything stands. The scene is kept from what the story shows, after every reply. Everyone else is where a story of this world last showed them. Plots move with the story's
            clock, and news arrives the way it would in life.
          </p>
        </div>
      </div>

      <section className="section" data-now="here">
        <div className="section-head">
          <h3>Here</h3>
          <a href={href.story(worldId, storyId, "who")}>Change it</a>
        </div>
        <div className="now-here">
          <div className="now-place-name">{here.place || "Somewhere unnamed"}</div>
          {here.stands?.text.trim() && (
            <p className="now-state" data-place-state>
              {here.stands.text}
            </p>
          )}
          <div className="scene-facts">
            {here.storyTime && <span>{when(here.storyTime)}</span>}
            {here.weather && <span>{here.weather}</span>}
            {sceneOwn.map((f) => (
              <span key={f.id}>
                {f.name}: {here.own[ownKey(f.id)]!.text}
              </span>
            ))}
          </div>
        </div>
        <ul className="now-people">
          {present.map((p) => {
            const bits = [p.lines.doing?.text, p.lines.look?.text, p.lines.seems?.text, ...here.fields.filter((f) => f.about === "person" && p.own[ownKey(f.id)]?.text.trim()).map((f) => `${f.name}: ${p.own[ownKey(f.id)]!.text}`)]
              .map((t) => t?.trim())
              .filter(Boolean);
            return (
              <li key={p.personId} data-here={p.name}>
                <span className="now-name">{p.name}</span>
                {p.player && <span className="fine"> you</span>}
                {bits.length > 0 && <span className="now-doing"> {bits.join(" ")}</span>}
              </li>
            );
          })}
          {gone.map((p) => (
            <li key={p.personId} data-here={p.name}>
              <span className="now-name now-gone">{p.name}</span>
              <span className="fine"> left the scene</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="section" data-now="near">
        <div className="section-head">
          <h3>Close by{view.area ? <span className="fine"> {view.area}</span> : null}</h3>
        </div>
        {near.length === 0 ? (
          <p className="fine">Nobody has been seen close by, and nothing has happened there lately.</p>
        ) : (
          <ul className="now-places">
            {near.map((p) => (
              <PlaceBlock key={p.name} p={p} here={isHere(p)} />
            ))}
          </ul>
        )}
      </section>

      {(far.length > 0 || view.elsewhere.length > 0) && (
        <section className="section" data-now="far">
          <div className="section-head">
            <h3>Further off</h3>
          </div>
          {far.length > 0 && <ul className="now-places">{far.map((p) => <PlaceBlock key={p.name} p={p} here={false} />)}</ul>}
          {view.elsewhere.length > 0 && (
            <ul className="now-people" data-now="elsewhere">
              {view.elsewhere.map((s) => (
                <SeenLine key={s.personId} s={s} withPlace />
              ))}
            </ul>
          )}
        </section>
      )}

      {(quiet.length > 0 || view.unseen.length > 0) && (
        <section className="section" data-now="quiet">
          <div className="section-head">
            <h3>Nothing known</h3>
          </div>
          {quiet.length > 0 && <p className="fine">No one has been seen and nothing has happened at: {quiet.join(", ")}.</p>}
          {view.unseen.length > 0 && <p className="fine" data-now="unseen">No story has shown yet: {view.unseen.join(", ")}.</p>}
        </section>
      )}

      <section className="section" data-now="plots">
        <div className="section-head">
          <h3>Plots</h3>
        </div>
        {view.plots.length === 0 ? (
          <p className="fine">No plots are written for this world. They are written on the world's own page, under Plots.</p>
        ) : (
          <ul className="now-plots">
            {view.plots.map((p) => (
              <li key={p.id} data-plot={p.title}>
                <span className="now-name">{p.title}</span>
                <span className="fine">
                  {" "}
                  {[p.where, `${p.done} of ${p.steps} ${p.steps === 1 ? "step" : "steps"} have happened`, PLOT_WORD[p.state], p.next ? `Next move due ${when(p.next)}` : ""].filter(Boolean).join(". ")}.
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="section" data-now="news">
        <div className="section-head">
          <h3>News that has reached this story</h3>
          <a href={href.changes(worldId, storyId)}>Big changes</a>
        </div>
        {view.news.length === 0 ? (
          <p className="fine">Nothing that would have reached your character yet.</p>
        ) : (
          <ul className="now-plots">
            {view.news.map((n, i) => (
              <li key={i}>
                {n.what}{" "}
                <span className="fine">
                  {[n.where, when(n.when), n.how.charAt(0).toUpperCase() + n.how.slice(1), n.told ? "The story has told it" : "Not told in the story yet"].filter(Boolean).join(". ")}.
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Past worldId={worldId} storyId={storyId} stamp={stamp} onShow={onShow} />
    </main>
  );
}
