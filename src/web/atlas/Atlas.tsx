// The Atlas's own page: the world it is of, one box that looks through all of
// it, and its chapters, each with a line on what is in it.

import { useEffect, useId, useState } from "react";
import type { AppState, WorldDetail, WorldSummary } from "../../shared/types.ts";
import { api } from "../api.ts";
import { go, href, useApp, type IndexWord } from "../App.tsx";
import { storyLeft } from "../play/left.ts";
import { Loading } from "../ui.tsx";
import { atlasFor, type AtlasWorld, type Chapter } from "./chapters.ts";
import { chaptersNamed, findIn, readAtlas, type AtlasFind } from "./search.ts";
import "./atlas.css";

/** The story a chapter about a story leads to: the one that is open, the one that was left, or the one played last. */
export function storyFor(world: Pick<WorldDetail, "id" | "stories">, open: number | null): { id: number; title: string } | null {
  const { stories } = world;
  const was = storyLeft();
  const last = [...stories].sort((a, b) => (b.lastPlayedAt ?? b.createdAt).localeCompare(a.lastPlayedAt ?? a.createdAt))[0];
  return stories.find((s) => s.id === open) ?? (was?.worldId === world.id ? stories.find((s) => s.id === was.storyId) : undefined) ?? last ?? null;
}

/** Where a chapter is, or null when it is about a story and the world has none. */
export function chapterAt(worldId: string, c: Chapter, storyId: number | null): string | null {
  if (c.of === "world") return c.id === "memory" && storyId !== null ? href.story(worldId, storyId, "memory") : href.world(worldId, c.id);
  return storyId === null ? null : href.story(worldId, storyId, c.id);
}

/** The word "Atlas" in a list of words. `asks` are its pages where something waits for an answer: what they say is beside the word. */
export function atlasWord(worldId: string, section: string, notes: Partial<Record<string, string>> = {}, asks: readonly string[] = []): IndexWord {
  const waiting = asks.flatMap((id) => notes[id] ?? []).join(", ");
  return { to: href.world(worldId, "atlas"), word: "Atlas", current: section === "atlas", ...(waiting ? { note: waiting } : {}) };
}

/**
 * The list of words down the left while one of the Atlas's pages is open: the way back to the Atlas
 * on top, then its pages in their groups, each group under its name. Null anywhere else, the Atlas's
 * own front page too: that page says them itself, once. `open` is the story that is open, if one is;
 * `storyId` the one that pages about a story lead to.
 */
export function atlasList(app: AppState, world: AtlasWorld, worldId: string, open: number | null, storyId: number | null, section: string, notes: Partial<Record<string, string>> = {}): IndexWord[][] | null {
  const groups = atlasFor(app, world, section);
  if (!groups.some((g) => g.chapters.some((c) => c.id === section))) return null;
  const words = groups.map((g) =>
    g.chapters.flatMap((c, i): IndexWord[] => {
      const to = chapterAt(worldId, c, c.of === "world" ? open : storyId);
      return to === null ? [] : [{ to, word: c.word, current: c.id === section, ...(i === 0 ? { over: g.name } : {}), ...(notes[c.id] ? { note: notes[c.id] } : {}) }];
    }),
  );
  return [[{ to: href.world(worldId, "atlas"), word: "Atlas", back: true }], ...words.filter((w) => w.length > 0)];
}

/** Turns to another world: its Atlas here, and its settings in Settings. */
function WorldPick({ world }: { world: WorldDetail }) {
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const id = useId();
  useEffect(() => {
    void api.worlds().then((w) => setWorlds(w.worlds), () => undefined);
  }, []);
  return (
    <div className="atlas-world">
      <label htmlFor={id}>World</label>
      <select id={id} value={world.id} onChange={(e) => go(href.world(e.target.value, "atlas"))} data-atlas-world>
        {worlds.some((w) => w.id === world.id) ? null : <option value={world.id}>{world.name}</option>}
        {worlds.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Atlas({ world, storyId, notes = {} }: { world: WorldDetail; /** The story that is open, if one is. */ storyId: number | null; /** What waits in a chapter, such as a question to answer. */ notes?: Partial<Record<string, string>> }) {
  const { app } = useApp();
  const [typed, setTyped] = useState("");
  const [all, setAll] = useState<AtlasFind[] | null>(null);
  const story = storyFor(world, storyId);
  const looking = typed.trim();
  const wanted = looking !== "";
  const of = story?.id ?? null;

  // Read once something is looked for, and not before: it asks for every page of the Atlas.
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    setAll(null);
    void readAtlas(world, of).then((found) => !gone && setAll(found));
    return () => {
      gone = true;
    };
  }, [wanted, world, of]);

  const groups = atlasFor(app, world).map((g) => ({
    ...g,
    chapters: g.chapters.flatMap((c) => {
      const to = chapterAt(world.id, c, c.of === "world" ? storyId : of);
      return to === null ? [] : [{ ...c, to }];
    }),
  }));
  const counts: Partial<Record<string, string>> = { people: String(world.people.length), places: String(world.places.length) };
  const named = wanted ? chaptersNamed(groups.flatMap((g) => g.chapters), looking) : [];
  const found = wanted && all ? findIn(all, looking) : [];

  return (
    <div className="atlas">
      <div className="atlas-top">
        <WorldPick world={world} />
        <search>
          <input
            type="search"
            aria-label="Search the Atlas"
            placeholder="Find anyone or anything"
            value={typed}
            maxLength={100}
            autoComplete="off"
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && typed) {
                e.preventDefault();
                setTyped("");
              }
            }}
          />
        </search>
      </div>

      {wanted ? (
        <section className="section" aria-label="Found in the Atlas" data-atlas-found>
          {named.length > 0 && (
            <div className="card-list">
              {named.map((c) => (
                <a key={c.id} className="list-row" href={c.to}>
                  <div className="list-row-main">
                    <div className="list-row-title">{c.word}</div>
                    <div className="list-row-sub">{c.about}</div>
                  </div>
                </a>
              ))}
            </div>
          )}
          {!all && <Loading what="the Atlas" />}
          {all && found.length === 0 && named.length === 0 && <p className="muted">Nothing in the Atlas says that.</p>}
          {found.length > 0 && (
            <ul className="atlas-found">
              {found.map((f, i) => (
                <li key={i}>
                  <a href={f.to}>
                    <span className="atlas-found-name">{f.name}</span>
                    <small>{f.where}</small>
                    {f.text && <span className="atlas-found-text">{f.text}</span>}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        groups.map(
          (g) =>
            g.chapters.length > 0 && (
              <section key={g.id} className="section atlas-group" aria-label={g.name}>
                <h2>{g.name}</h2>
                {g.id === "happening" && storyId === null && story && <p className="fine">In {story.title}, the story played last.</p>}
                <ul className="atlas-chapters">
                  {g.chapters.map((c) => (
                    <li key={c.id}>
                      <a href={c.to} data-chapter={c.id}>
                        <span className="atlas-word">
                          {c.word}
                          {counts[c.id] && <span className="atlas-count"> {counts[c.id]}</span>}
                        </span>
                        <span className="atlas-about">{c.about}</span>
                        {notes[c.id] && <span className="atlas-note">{notes[c.id]}</span>}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ),
        )
      )}
    </div>
  );
}
