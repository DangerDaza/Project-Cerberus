// One world: its stories, its people and places, and what the narrator is told about it.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { withoutEnemies } from "../../shared/enemies.ts";
import type { Person, Place, StorySummary, WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { ChatImport } from "../chat/ChatImport.tsx";
import { ConfirmDelete, DeletedList } from "../deleting.tsx";
import { Frame, go, href, PageError, useApp, type IndexWord, type WorldSection } from "../App.tsx";
import { People } from "../people/People.tsx";
import { LorePage } from "../lore/LorePage.tsx";
import { Sibyl, useRoomBeside } from "../sibyl/Sibyl.tsx";
import { sibylChanged } from "../sibyl/api.ts";
import { Days } from "../days/Days.tsx";
import { WouldBeHere } from "../days/Would.tsx";
import { introWords } from "../../shared/stintro.ts";
import { IntroPick, Intros, type Opens } from "../intros/Intros.tsx";
import { StoryBooks, StoryBooksPick, useLoreView } from "../lore/StoryBooks.tsx";
import { Material } from "./Material.tsx";
import { Memory } from "./Memory.tsx";
import { Happened, Plots, SecondStory } from "./Moves.tsx";
import { Rumours } from "./Rumours.tsx";
import { WorldRulebook } from "../rulebook/WorldRulebook.tsx";
import { ago } from "../lib.ts";
import { startingAt } from "../../shared/time.ts";
import { Button, Field, Loading, Modal, Notice, ToldPick } from "../ui.tsx";
import { presetSummary } from "./Presets.tsx";
import { newCharacter } from "../newCharacter.ts";
import { leaveSafely, useUnsaved } from "../leaving.tsx";
import { storyLeft } from "../play/left.ts";
import { Atlas, atlasWords, storyFor } from "../atlas/Atlas.tsx";
import { chapterWord } from "../atlas/chapters.ts";
import { KeptLine } from "../starters.tsx";
import { Start } from "./Start.tsx";
import { Belongings, PastOf, Revenge, Visited, Web } from "./Web.tsx";
import { storyBegunHere } from "../voice/byItself.ts";

/** The pages wanted most, which a narrow screen keeps in sight above every other. */
const NEAR: [WorldSection, string][] = [
  ["stories", "Stories"],
  ["atlas", "Atlas"],
  ["people", "People"],
  ["places", "Places"],
];

/**
 * Starts a download and leaves the page where it is. The server names the
 * file. It is a button and not a link, so that a story's title leads to one
 * place only: the story.
 */
function saveFile(url: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  document.body.append(link);
  link.click();
  link.remove();
}

export function World({
  worldId,
  section,
  atIndex,
}: {
  worldId: string;
  /** Which of the world's pages is showing. */
  section: WorldSection;
  /** On a narrow screen: the list of those pages alone. */
  atIndex: boolean;
}) {
  const { app } = useApp();
  const [world, setWorld] = useState<WorldDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Sibyl stands beside the page, on a screen with room for both. */
  const [beside, setBeside] = useState(false);
  const room = useRoomBeside();
  const sibylHere = beside && room && section !== "sibyl";

  const load = useCallback(async () => {
    try {
      setWorld(await api.world(worldId));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (world) document.title = `${world.name}, Cerberus`;
    return () => {
      document.title = "Cerberus";
    };
  }, [world]);

  // Come here from one of this world's stories, the way back to it is in sight.
  const from = storyLeft();
  const left = from?.worldId === worldId && world?.stories.some((s) => s.id === from.storyId) ? href.story(worldId, from.storyId) : undefined;

  const words: IndexWord[][] = [
    [{ to: href.world(worldId), word: "Stories", current: section === "stories" }],
    ...atlasWords(app, worldId, null, world ? (storyFor(world, null)?.id ?? null) : null, section),
    // She stands beside the page where there is room for both, and has a page of her own where there is not.
    [room && section !== "sibyl" ? { to: href.world(worldId, "sibyl"), word: "Sibyl", current: sibylHere, onPick: () => setBeside(!beside) } : { to: href.world(worldId, "sibyl"), word: "Sibyl", current: section === "sibyl" }],
    [
      ...(left ? [{ to: left, word: "Back to the story" }] : []),
      { to: href.settings(), word: "Settings" },
      { to: href.guide(), word: "Guide" },
      { to: api.backupUrl(worldId), word: "Save a backup", download: true, title: "Everything in this world as one file. AI keys are not in it." },
      { to: href.worlds(), word: "All worlds" },
    ],
  ];

  const near = NEAR.map(([id, word]) => ({ to: href.world(worldId, id), word, current: section === id }));

  const kept = (): void => {
    void load();
    sibylChanged();
  };

  return (
    <div className="with-sibyl" data-beside={sibylHere || undefined}>
    <Frame name={world?.name ?? "This world"} indexWord="More" words={words} indexAt={href.worldPages(worldId)} atIndex={atIndex} near={near} left={left} wide={section === "lore" || section === "web"}>
      {error ? (
        <PageError message={error} onRetry={() => void load()} />
      ) : !world ? (
        <main className="page">
          <Loading what="this world" />
        </main>
      ) : (
        <WorldPage
          world={world}
          section={section}
          storyId={null}
          onWorld={setWorld}
          onChange={() => void load()}
          onKept={kept}
          sibyl={{ here: sibylHere, onPick: room ? () => setBeside(!beside) : undefined }}
        />
      )}
    </Frame>
      {sibylHere && (
        <aside className="sibyl-beside pressable" aria-label="Sibyl">
          <div className="section-head">
            <h2>Sibyl</h2>
            <Button look="quiet" small onClick={() => leaveSafely(() => setBeside(false))}>
              Close
            </Button>
          </div>
          <Sibyl worldId={worldId} onKept={kept} />
        </aside>
      )}
    </div>
  );
}

/** One page of a world. `storyId` is the story it lies over, when it was opened from inside one. */
function WorldPage({
  world,
  section,
  storyId,
  notes,
  onWorld,
  onChange,
  onKept,
  sibyl,
}: {
  world: WorldDetail;
  section: WorldSection;
  storyId: number | null;
  notes?: Partial<Record<string, string>>;
  onWorld: (w: WorldDetail) => void;
  /** Something changed that did not come back with the world: read it again. */
  onChange: () => void;
  /** Something Sibyl suggested was kept. */
  onKept: () => void;
  /** Whether Sibyl stands beside this page, and what shows or hides her there. */
  sibyl?: { here: boolean; onPick?: () => void } | undefined;
}) {
  if (section === "memory") return <Memory worldId={world.id} />;
  if (section === "lore") return <LorePage worldId={world.id} sibyl={sibyl} />;
  return (
    <main className="page">
      <div className="page-head">
        {section === "stories" ? (
          // The world's own front: its name, and what it is.
          <h1 className="world-title">{world.name}</h1>
        ) : (
          <>
            <p className="page-of">{world.name}</p>
            <h1>{section === "atlas" ? "Atlas" : section === "sibyl" ? "Sibyl" : chapterWord(section)}</h1>
          </>
        )}
        {section === "stories" && world.premise && <p>{world.premise}</p>}
      </div>
      {section === "stories" && (
        <>
          <Stories world={world} onChange={onWorld} />
          {world.stories.length > 0 && <SecondStory world={world} />}
        </>
      )}
      {section === "atlas" && <Atlas world={world} storyId={storyId} notes={notes} />}
      {section === "happened" && <Happened world={world} />}
      {section === "plots" && <Plots world={world} />}
      {section === "people" && <People world={world} onChange={onChange} onWorld={onWorld} />}
      {section === "web" && <Web world={world} />}
      {section === "things" && <Belongings world={world} />}
      {section === "revenge" && <Revenge world={world} />}
      {section === "places" && <Places world={world} onChange={onWorld} />}
      {section === "days" && <Days world={world} />}
      {section === "talk" && <Rumours world={world} />}
      {section === "material" && <Material world={world} />}
      {section === "rulebook" && <WorldRulebook world={world} />}
      {section === "sibyl" && <Sibyl worldId={world.id} onKept={onKept} />}
      {section === "start" && <Start world={world} onChange={onWorld} />}
      {section === "about" && <About world={world} onChange={onWorld} />}
    </main>
  );
}

/** A page of the world opened inside one of its stories, which goes on behind it. */
export function WorldInStory({ worldId, storyId, section, notes, stamp }: { worldId: string; storyId: number; section: WorldSection; notes: Partial<Record<string, string>>; /** Changes when the story does, so that the page is read again. */ stamp: string }) {
  const [world, setWorld] = useState<WorldDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setWorld(await api.world(worldId));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId]);
  useEffect(() => {
    void load();
  }, [load, stamp]);
  const kept = (): void => {
    void load();
    sibylChanged();
  };
  if (error) return <PageError message={error} onRetry={() => void load()} />;
  if (!world) {
    return (
      <main className="page">
        <Loading what="this world" />
      </main>
    );
  }
  return <WorldPage world={world} section={section} storyId={storyId} notes={notes} onWorld={setWorld} onChange={() => void load()} onKept={kept} />;
}

function Stories({ world, onChange }: { world: WorldDetail; onChange: (w: WorldDetail) => void }) {
  const { app } = useApp();
  const [starting, setStarting] = useState(false);
  const [changing, setChanging] = useState<StorySummary | null>(null);
  const [deleting, setDeleting] = useState<StorySummary | null>(null);
  const [booksOf, setBooksOf] = useState<StorySummary | null>(null);
  const names = new Map(world.people.map((p) => [p.id, p.name]));

  return (
    <section className="section">
      <div className="section-head">
        <h3>Stories in this world</h3>
        {world.stories.length > 0 && (
          <Button look="primary" onClick={() => setStarting(true)}>
            New story
          </Button>
        )}
      </div>

      {app.connections.length === 0 && (
        <Notice kind="info">
          No AI is connected yet, so nothing can narrate. <a href={href.settings("connections")}>Connect one in Settings</a> first.
        </Notice>
      )}

      <KeptLine kept={world.kept} />

      {app.seeds && world.stories.length === 0 && !world.suggestedStory && world.people.length <= 1 && (
        <Notice kind="info">
          <span data-empty-world>
            {world.people.length === 0 ? "Nobody lives here yet, and nothing is going on." : "Only one person lives here, and nothing is going on."} A story goes its own way when the world has people who want things,
            places and trouble in it. <a href={href.world(world.id, "start")}>Have some suggested</a>, or <a href={href.world(world.id, "people")}>add your own</a>.
          </span>
        </Notice>
      )}

      {world.stories.length === 0 ? (
        <div className="empty">
          <p>No stories here yet.</p>
          {world.suggestedStory && (
            <p>
              This world comes with a first one ready to go: <b>{world.suggestedStory.title}</b>.
            </p>
          )}
          <Button look="primary" onClick={() => setStarting(true)}>
            Start the first story
          </Button>
        </div>
      ) : (
        <div className="card-list">
          {world.stories.map((s) => (
            <div key={s.id} className="story-row">
              <a className="list-row" href={href.story(world.id, s.id)}>
                <div className="list-row-main">
                  <div className="list-row-title story-title">{s.title}</div>
                  <div className="list-row-sub">
                    You play {names.get(s.playerId) ?? "someone"}. {s.replyCount === 1 ? "1 reply" : `${s.replyCount} replies`} in{" "}
                    {s.sceneCount === 1 ? "1 scene" : `${s.sceneCount} scenes`}, last played {ago(s.lastPlayedAt ?? s.createdAt)}.
                  </div>
                </div>
              </a>
              <Button
                small
                onClick={() => saveFile(api.storyFileUrl(world.id, s.id))}
                aria-label={`Save ${s.title} as a file`}
                title="The whole story as one file you can keep, read anywhere, or drop into a notes app. Only what you have been shown is in it."
              >
                Save as a file
              </Button>
              <Button small onClick={() => setBooksOf(s)} aria-label={`Lorebooks for ${s.title}`}>
                Lorebooks
              </Button>
              <Button small onClick={() => setChanging(s)} aria-label={`Rename or delete ${s.title}`}>
                Rename or delete
              </Button>
            </div>
          ))}
        </div>
      )}

      <ChatImport world={world} onChange={onChange} />

      <DeletedList title="Deleted stories" things={world.deleted.stories} onPutBack={async (id) => onChange(await api.restoreStory(world.id, id))} />
      <Intros world={world} onChange={onChange} />

      {starting && <NewStory world={world} onWorld={onChange} onClose={() => setStarting(false)} />}
      {booksOf && <StoryBooks worldId={world.id} story={booksOf} onClose={() => setBooksOf(null)} />}
      {changing && (
        <StoryForm
          worldId={world.id}
          story={changing}
          onClose={() => setChanging(null)}
          onSaved={(w) => {
            setChanging(null);
            onChange(w);
          }}
          onDelete={() => {
            setDeleting(changing);
            setChanging(null);
          }}
        />
      )}
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.title}?`}
          word="Delete the story"
          onKeep={() => setDeleting(null)}
          onDelete={async () => {
            const w = await api.deleteStory(world.id, deleting.id);
            setDeleting(null);
            onChange(w);
          }}
        >
          <p>The story leaves this list, and it can't be read or played while it is gone.</p>
          <p>
            It is not destroyed. It stays in the world's file, and <b>Put it back</b>, under the list of stories, brings it back as it was, every reply and every version.
          </p>
          <p>What the world learned while it was played stays: its memory notes, what has happened, what people are saying.</p>
        </ConfirmDelete>
      )}
    </section>
  );
}

/** A story's title, and the way to delete it. Everything else about a story is changed by playing it. */
function StoryForm({
  worldId,
  story,
  onSaved,
  onDelete,
  onClose,
}: {
  worldId: string;
  story: StorySummary;
  onSaved: (w: WorldDetail) => void;
  /** Asks first: nothing is deleted by pressing it. */
  onDelete: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(story.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.renameStory(worldId, story.id, title));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={story.title}
      onClose={onClose}
      footer={
        <>
          <Button look="primary" type="submit" form="story-title-form" disabled={busy || !title.trim() || title.trim() === story.title}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button onClick={onDelete}>Delete this story</Button>
        </>
      }
    >
      <form id="story-title-form" className="form" onSubmit={(e) => void save(e)}>
        <Field label="Title">
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required autoFocus />
        </Field>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}

function NewStory({ world, onWorld, onClose }: { world: WorldDetail; onWorld: (w: WorldDetail) => void; onClose: () => void }) {
  // The ready-made story is offered only while the world has none, so a second
  // story never starts as a copy of the first.
  const suggested = world.stories.length === 0 ? world.suggestedStory : null;
  const folk = withoutEnemies(world.people);
  const players = folk.filter((p) => p.role === "player");
  const playable = players.length > 0 ? players : folk;
  const suggestedPlayer = world.people.find((p) => p.name === suggested?.playerName);

  const [title, setTitle] = useState(suggested?.title ?? "");
  const [playerId, setPlayerId] = useState<number>(suggestedPlayer?.id ?? playable[0]?.id ?? 0);
  const [place, setPlace] = useState(suggested?.scene.place ?? "");
  const [weather, setWeather] = useState(suggested?.scene.weather ?? "");
  const [castIds, setCastIds] = useState<number[]>(
    world.people.filter((p) => suggested?.castNames.includes(p.name)).map((p) => p.id),
  );
  const [opening, setOpening] = useState(suggested?.opening ?? "");
  const [opens, setOpens] = useState<Opens>({ introId: null, asIs: true });
  const lore = useLoreView(world.id);
  const [bookIds, setBookIds] = useState<number[]>([]);
  // The words it begins with: the picked intro's, or the box's.
  const intro = world.intros.find((i) => i.id === opens.introId);
  const introSays = intro ? introWords(intro, { playerName: world.people.find((p) => p.id === playerId)?.name ?? "", people: world.people.map((p) => p.name) }) : null;
  // The ready-made opening goes with its own hour. One that was written here may name another, and so may an
  // intro: in its first paragraph, since further on a long one may speak of other days.
  const says = introSays === null ? opening : (introSays.trim().split(/\n\s*\n/)[0] ?? "");
  const storyTime = introSays === null && opening === suggested?.opening ? world.startsAt : startingAt(world.startsAt, says);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const others = folk.filter((p) => p.id !== playerId);
  const nameOf = (id: number): string => world.people.find((p) => p.id === id)?.name ?? "";

  async function begin(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { storyId } = await api.createStory(world.id, {
        title: title.trim() || "Untitled story",
        playerId,
        scene: { place, storyTime, weather },
        castIds: castIds.filter((id) => id !== playerId),
        opening: introSays !== null && !opens.asIs ? introSays : opening,
        ...(intro && opens.asIs ? { introId: intro.id } : {}),
        bookIds,
      });
      storyBegunHere(world.id, storyId);
      go(href.story(world.id, storyId));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  // Making someone is done on the People page, which opens with the form for it.
  const toNewCharacter = (): void => {
    onClose();
    newCharacter(world.id);
  };

  if (folk.length === 0) {
    // The page of people is one word away, so the dialog leads there itself.
    const toPeople = (): void => {
      onClose();
      go(href.world(world.id, "people"));
    };
    return (
      <Modal
        title="A new story"
        onClose={onClose}
        footer={
          <Button look="primary" onClick={toPeople}>
            Go to People
          </Button>
        }
      >
        <p>A story needs someone for you to play, and nobody is in this world yet. Add a person on its People page first.</p>
      </Modal>
    );
  }

  return (
    <Modal
      wide
      title="A new story"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="story-form" disabled={busy || !playerId}>
            {busy ? "Beginning…" : "Begin"}
          </Button>
        </>
      }
    >
      <form id="story-form" className="form" onSubmit={(e) => void begin(e)}>
        <div className="form-two">
          <Field label="Title">
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Untitled story" autoFocus />
          </Field>
          <Field label="Who you play" hint="The narrator never speaks or acts for this person.">
            <select value={playerId} onChange={(e) => setPlayerId(Number(e.target.value))}>
              {playable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="row">
          <span className="muted">Someone new to play? They are made first, on the People page.</span>
          <Button small onClick={() => leaveSafely(toNewCharacter)}>
            New character
          </Button>
        </div>

        <SceneFields
          places={world.places}
          value={{ place, weather }}
          onChange={(s) => {
            setPlace(s.place);
            setWeather(s.weather);
          }}
        />

        {others.length > 0 && (
          <Field label="Who is there when it begins">
            <PeoplePicker people={others} picked={castIds} onChange={setCastIds} />
          </Field>
        )}
        {others.length > 0 && (
          <WouldBeHere worldId={world.id} places={world.places} people={others} scene={{ place, storyTime }} picked={castIds} onChange={setCastIds} />
        )}

        <IntroPick
          world={world}
          playerName={nameOf(playerId)}
          value={opens}
          onPick={(next, intro) => {
            setOpens(next);
            // Whoever's card it came on is there when it begins. The tick shows it, and can be taken off.
            const theirs = intro?.from ? others.find((p) => p.name.toLowerCase() === intro.from.toLowerCase()) : undefined;
            if (theirs) setCastIds((was) => (was.includes(theirs.id) ? was : [...was, theirs.id]));
          }}
          onWorld={onWorld}
        >
          <Field
            label="How it opens"
            hint="A line or two on the moment the story starts in, and whether it is morning or night if that matters. The narrator writes the opening from this. Leave it empty for an ordinary moment in that place."
          >
            <textarea value={opening} onChange={(e) => setOpening(e.target.value)} rows={3} />
          </Field>
        </IntroPick>
        {lore.view && <StoryBooksPick worldId={world.id} storyId={null} view={lore.view} picked={bookIds} onPick={setBookIds} onView={lore.setView} />}
        {lore.error && <Notice>The lorebooks could not be read: {lore.error}</Notice>}
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}

/** Where, and the weather. Used for a new story and for each new scene. When it is, the app keeps by itself. */
export function SceneFields<T extends { place: string; weather: string }>({ places, value, onChange }: { places: Place[]; value: T; onChange: (next: T) => void }) {
  const listId = "places-list";
  return (
    <div className="form-two">
      <Field label="Where">
        <input
          type="text"
          value={value.place}
          onChange={(e) => onChange({ ...value, place: e.target.value })}
          list={listId}
          maxLength={200}
          placeholder="A place in this world, or somewhere new"
        />
        <datalist id={listId}>
          {places.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>
      </Field>
      <Field label="Weather">
        <input type="text" value={value.weather} onChange={(e) => onChange({ ...value, weather: e.target.value })} maxLength={120} placeholder="Rain" />
      </Field>
    </div>
  );
}

export function PeoplePicker({
  people,
  picked,
  onChange,
}: {
  people: Person[];
  picked: number[];
  onChange: (ids: number[]) => void;
}) {
  return (
    <div className="pick-list">
      {people.map((p) => (
        <label key={p.id} className="pick">
          <input
            type="checkbox"
            checked={picked.includes(p.id)}
            onChange={(e) => onChange(e.target.checked ? [...picked, p.id] : picked.filter((id) => id !== p.id))}
          />
          <span className="pick-name">{p.name}</span>
        </label>
      ))}
    </div>
  );
}

// ---- places ----------------------------------------------------------------------------

function Places({ world, onChange }: { world: WorldDetail; onChange: (w: WorldDetail) => void }) {
  const [editing, setEditing] = useState<Place | "new" | null>(null);
  const [deleting, setDeleting] = useState<Place | null>(null);
  const [past, setPast] = useState<Place | null>(null);
  return (
    <section className="section">
      <div className="section-head">
        <h3>Places the narrator knows</h3>
        <Button onClick={() => setEditing("new")}>Add a place</Button>
      </div>
      {world.places.length === 0 ? (
        <div className="empty">
          <p>No places yet. A scene can still happen anywhere you name.</p>
        </div>
      ) : (
        <div className="card-list">
          {world.places.map((p) => (
            <div key={p.id} className="place-row">
              <button type="button" className="list-row" onClick={() => setEditing(p)}>
                <div className="list-row-main">
                  <div className="list-row-title">
                    {p.name}
                    {p.area && <span className="fine"> in {p.area}</span>}
                  </div>
                  <div className="list-row-sub">{p.description || "No description yet."}</div>
                </div>
              </button>
              <Button small onClick={() => setPast(p)} aria-label={`What happened at ${p.name}`}>
                What happened here
              </Button>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <PlaceForm
          worldId={world.id}
          areas={[...new Set(world.places.map((p) => p.area).filter(Boolean))]}
          existing={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(w) => {
            setEditing(null);
            onChange(w);
          }}
          onDelete={
            editing === "new"
              ? undefined
              : () => {
                  setDeleting(editing);
                  setEditing(null);
                }
          }
        />
      )}
      {past && <PastOf worldId={world.id} of={{ kind: "place", id: past.id, name: past.name }} onClose={() => setPast(null)} />}
      <Visited worldId={world.id} stamp={world.places.map((p) => p.name).join("|")} />
      <DeletedList title="Deleted places" things={world.deleted.places} onPutBack={async (id) => onChange(await api.restorePlace(world.id, id))} />
      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          word="Delete this place"
          onKeep={() => setDeleting(null)}
          onDelete={async () => {
            const w = await api.deletePlace(world.id, deleting.id);
            setDeleting(null);
            onChange(w);
          }}
        >
          <p>{deleting.name} leaves the places the narrator knows. A scene that is set there keeps its name and its words.</p>
          <p>
            It is not destroyed. <b>Put it back</b>, under the list of places, brings it back as it was.
          </p>
        </ConfirmDelete>
      )}
    </section>
  );
}

function PlaceForm({
  worldId,
  areas,
  existing,
  onSaved,
  onClose,
  onDelete,
}: {
  worldId: string;
  /** The parts of the world already in use, offered while typing. */
  areas: string[];
  existing?: Place;
  onSaved: (w: WorldDetail) => void;
  onClose: () => void;
  /** Asks first: nothing is deleted by pressing it. */
  onDelete?: () => void;
}) {
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [area, setArea] = useState(existing?.area ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    try {
      const input = { name, description, area };
      onSaved(existing ? await api.updatePlace(worldId, existing.id, input) : await api.createPlace(worldId, input));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={existing ? existing.name : "A new place"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="place-form" disabled={busy || !name.trim()}>
            Save
          </Button>
          {existing && onDelete && <Button onClick={onDelete}>Delete this place</Button>}
        </>
      }
    >
      <form id="place-form" className="form" onSubmit={(e) => void save(e)}>
        <Field label="Name">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required autoFocus={!existing} />
        </Field>
        <Field label="What it is like" hint="What someone standing there would notice. The narrator reads this before every reply.">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
        </Field>
        <Field
          label="The part of the world it is in"
          hint="A town, a district, a country. Places that share one are close: what happens in one is the talk of the others within hours. Leave it empty and the place counts as part of one neighbourhood with every other place left empty."
        >
          <input type="text" list="place-areas" value={area} onChange={(e) => setArea(e.target.value)} maxLength={120} />
        </Field>
        <datalist id="place-areas">
          {areas.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}

// ---- about -----------------------------------------------------------------------------

function About({ world, onChange }: { world: WorldDetail; onChange: (w: WorldDetail) => void }) {
  const [name, setName] = useState(world.name);
  const [premise, setPremise] = useState(world.premise);
  const [style, setStyle] = useState(world.style);
  const { app } = useApp();
  const [presetId, setPresetId] = useState(world.presetId ?? "");
  // Sibyl can set it while this page stands beside her: then the page goes by hers.
  useEffect(() => setPresetId(world.presetId ?? ""), [world.presetId]);
  // A preset that has been removed since reads as none.
  const known = app.presets.some((p) => p.id === presetId) ? presetId : "";
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const changed = name !== world.name || premise !== world.premise || style !== world.style || known !== (world.presetId ?? "");
  useUnsaved(changed);
  const count = (n: number, one: string, many: string): string => (n === 0 ? `no ${many}` : n === 1 ? `its 1 ${one}` : `its ${n} ${many}`);
  const stories = count(world.stories.length, "story", "stories");
  const people = count(withoutEnemies(world.people).length, "person", "people");

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onChange(await api.updateWorld(world.id, { name, premise, style, presetId: known }));
      setSaved(true);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section">
      <form className="form" onSubmit={(e) => void save(e)} onChange={() => setSaved(false)}>
        <Field label="Name">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
        </Field>
        <Field label="What is this world" hint="The narrator reads this before every reply, in every story set here.">
          <textarea value={premise} onChange={(e) => setPremise(e.target.value)} rows={6} />
        </Field>
        <ToldPick
          label="Preset"
          hint={
            <>
              A way of writing, made and changed under <a href={href.settings("presets")}>Settings</a>. What you write in the box below is added to it, and wins where the two differ.
            </>
          }
          options={[{ id: "", name: "None", about: "The narrator writes in its usual way." }, ...app.presets.map((p) => ({ id: p.id, name: p.name, about: p.about || presetSummary(p) }))]}
          value={known}
          onPick={setPresetId}
        />
        <Field label="How it should be written">
          <textarea value={style} onChange={(e) => setStyle(e.target.value)} rows={4} />
        </Field>
        {error && <Notice>{error}</Notice>}
        <div className="row">
          <Button look="primary" type="submit" disabled={busy || !changed || !name.trim()}>
            Save changes
          </Button>
          {saved && !changed && <span className="muted">Saved</span>}
        </div>
      </form>

      <div className="section delete-world">
        <h3>Delete this world</h3>
        <p className="muted">
          Takes the world off your list, with everything in it. It can be put back from the page that lists your worlds, until you delete it for good there.
        </p>
        <div className="row">
          <Button onClick={() => setDeleting(true)}>Delete this world</Button>
        </div>
      </div>
      {deleting && (
        <ConfirmDelete
          title={`Delete ${world.name}?`}
          word="Delete the world"
          onKeep={() => setDeleting(false)}
          onDelete={async () => {
            await api.deleteWorld(world.id);
            go(href.worlds());
          }}
        >
          <p>
            {world.name} leaves your list of worlds, with {stories}, {people} and everything else in it. Nothing in it can be read or played while it is gone.
          </p>
          <p>
            Nothing is destroyed yet. The world's file is moved aside on the PC, and <b>Put it back</b>, under your worlds, brings all of it back as it was.
          </p>
          <p>
            Only <b>Delete for good</b>, on that same page, removes it. If you may want it again one day, save a backup first.
          </p>
        </ConfirmDelete>
      )}
    </section>
  );
}
