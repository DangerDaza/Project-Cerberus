// One world: its stories, its people and places, and what the narrator is told about it.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Person, Place, WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { Crumb, go, href, PageError, TopBar, useApp } from "../App.tsx";
import { PersonForm } from "../forms.tsx";
import { Material } from "./Material.tsx";
import { Happened, Plots, SecondStory } from "./Moves.tsx";
import { Rumours } from "./Rumours.tsx";
import { ago, isPickerTime } from "../lib.ts";
import { Button, Field, Icon, Loading, Modal, Notice, Portrait } from "../ui.tsx";

type Tab = "stories" | "people" | "places" | "happened" | "plots" | "talk" | "material" | "about";

export function World({ worldId }: { worldId: string }) {
  const [world, setWorld] = useState<WorldDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("stories");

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

  if (error) {
    return (
      <>
        <TopBar />
        <PageError message={error} onRetry={() => void load()} />
      </>
    );
  }
  if (!world) {
    return (
      <>
        <TopBar />
        <Loading what="this world" />
      </>
    );
  }

  const tabs: [Tab, string, number | null][] = [
    ["stories", "Stories", world.stories.length],
    ["people", "People", world.people.length],
    ["places", "Places", world.places.length],
    ["happened", "What has happened", null],
    ["plots", "Plots", null],
    ["talk", "What people are saying", null],
    ["material", "Knives and chance", null],
    ["about", "About this world", null],
  ];

  return (
    <>
      <TopBar>
        <Crumb>{world.name}</Crumb>
      </TopBar>
      <main className="page">
        <div className="page-head">
          <div>
            <h1 className="world-title">{world.name}</h1>
            {world.premise && <p>{world.premise}</p>}
          </div>
          <div className="row">
            <a className="btn btn-default" href={href.memory(world.id)}>
              <Icon name="book" />
              <span>Memory</span>
            </a>
            <a className="btn btn-default" href={api.backupUrl(world.id)} download title="Everything in this world as one file. AI keys are not in it.">
              <Icon name="save" />
              <span>Save a backup</span>
            </a>
          </div>
        </div>

        <div className="tabs" role="tablist">
          {tabs.map(([id, label, n]) => (
            <button key={id} type="button" role="tab" className="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              {label}
              {n !== null && <span className="tab-count">{n}</span>}
            </button>
          ))}
        </div>

        {tab === "stories" && (
          <>
            <Stories world={world} />
            {world.stories.length > 0 && <SecondStory world={world} />}
          </>
        )}
        {tab === "happened" && <Happened world={world} />}
        {tab === "plots" && <Plots world={world} />}
        {tab === "people" && <People world={world} onChange={() => void load()} />}
        {tab === "places" && <Places world={world} onChange={setWorld} />}
        {tab === "talk" && <Rumours world={world} />}
        {tab === "material" && <Material world={world} />}
        {tab === "about" && <About world={world} onChange={setWorld} />}
      </main>
    </>
  );
}

// ---- stories ---------------------------------------------------------------------------

function Stories({ world }: { world: WorldDetail }) {
  const { app } = useApp();
  const [starting, setStarting] = useState(false);
  const names = new Map(world.people.map((p) => [p.id, p.name]));

  return (
    <section>
      <div className="section-head">
        <h3>Stories in this world</h3>
        <Button look="primary" icon="plus" onClick={() => setStarting(true)}>
          New story
        </Button>
      </div>

      {app.connections.length === 0 && (
        <Notice kind="info">
          No AI is connected yet, so nothing can narrate. <a href={href.settings()}>Connect one in Settings</a> first.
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
          <Button look="primary" icon="play" onClick={() => setStarting(true)}>
            Start the first story
          </Button>
        </div>
      ) : (
        <div className="card-list">
          {world.stories.map((s) => (
            <a key={s.id} className="list-row" href={href.story(world.id, s.id)}>
              <div className="list-row-main">
                <div className="list-row-title story-title">{s.title}</div>
                <div className="list-row-sub">
                  Playing {names.get(s.playerId) ?? "someone"} · {s.replyCount === 1 ? "1 reply" : `${s.replyCount} replies`} ·{" "}
                  {s.sceneCount === 1 ? "1 scene" : `${s.sceneCount} scenes`} · last played {ago(s.lastPlayedAt ?? s.createdAt)}
                </div>
              </div>
              <Icon name="forward" />
            </a>
          ))}
        </div>
      )}

      {starting && <NewStory world={world} onClose={() => setStarting(false)} />}
    </section>
  );
}

function NewStory({ world, onClose }: { world: WorldDetail; onClose: () => void }) {
  // The ready-made story is offered only while the world has none, so a second
  // story never starts as a copy of the first.
  const suggested = world.stories.length === 0 ? world.suggestedStory : null;
  const players = world.people.filter((p) => p.role === "player");
  const playable = players.length > 0 ? players : world.people;
  const suggestedPlayer = world.people.find((p) => p.name === suggested?.playerName);

  const [title, setTitle] = useState(suggested?.title ?? "");
  const [playerId, setPlayerId] = useState<number>(suggestedPlayer?.id ?? playable[0]?.id ?? 0);
  const [place, setPlace] = useState(suggested?.scene.place ?? "");
  const [storyTime, setStoryTime] = useState(suggested?.scene.storyTime ?? "");
  const [weather, setWeather] = useState(suggested?.scene.weather ?? "");
  const [castIds, setCastIds] = useState<number[]>(
    world.people.filter((p) => suggested?.castNames.includes(p.name)).map((p) => p.id),
  );
  const [opening, setOpening] = useState(suggested?.opening ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const others = world.people.filter((p) => p.id !== playerId);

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
        opening,
      });
      go(href.story(world.id, storyId));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  if (world.people.length === 0) {
    return (
      <Modal title="A new story" onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
        <p>A story needs someone for you to play. Add a person on the People tab first.</p>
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
          <Button look="primary" icon="play" type="submit" form="story-form" disabled={busy || !playerId}>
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

        <SceneFields
          places={world.places}
          value={{ place, storyTime, weather }}
          onChange={(s) => {
            setPlace(s.place);
            setStoryTime(s.storyTime);
            setWeather(s.weather);
          }}
        />

        {others.length > 0 && (
          <Field label="Who is there when it begins">
            <PeoplePicker people={others} picked={castIds} onChange={setCastIds} />
          </Field>
        )}

        <Field
          label="How it opens"
          hint="A line or two on the moment the story starts in. The narrator writes the opening from this. Leave it empty for an ordinary moment in that place."
        >
          <textarea value={opening} onChange={(e) => setOpening(e.target.value)} rows={3} />
        </Field>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}

/** Where, when and the weather. Used for a new story and for each new scene. */
export function SceneFields({
  places,
  value,
  onChange,
}: {
  places: Place[];
  value: { place: string; storyTime: string; weather: string };
  onChange: (next: { place: string; storyTime: string; weather: string }) => void;
}) {
  // A date picker for stories on a calendar, or plain words for ones that are not.
  const [words, setWords] = useState(value.storyTime !== "" && !isPickerTime(value.storyTime));
  const listId = "places-list";
  return (
    <>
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
      <div className="form-two">
        <Field
          label="When"
          hint={
            <button
              type="button"
              className="btn btn-quiet btn-small"
              style={{ padding: 0 }}
              onClick={() => {
                setWords(!words);
                onChange({ ...value, storyTime: "" });
              }}
            >
              {words ? "Pick a date and time instead" : "Write it in words instead"}
            </button>
          }
        >
          {words ? (
            <input
              type="text"
              value={value.storyTime}
              onChange={(e) => onChange({ ...value, storyTime: e.target.value })}
              maxLength={40}
              placeholder="The third night of the siege"
            />
          ) : (
            <input
              type="datetime-local"
              value={isPickerTime(value.storyTime) ? value.storyTime.slice(0, 16) : ""}
              onChange={(e) => onChange({ ...value, storyTime: e.target.value })}
            />
          )}
        </Field>
        <Field label="Weather">
          <input
            type="text"
            value={value.weather}
            onChange={(e) => onChange({ ...value, weather: e.target.value })}
            maxLength={120}
            placeholder="Rain"
          />
        </Field>
      </div>
    </>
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
          <Portrait name={p.name} size={26} />
          <span className="pick-name">{p.name}</span>
        </label>
      ))}
    </div>
  );
}

// ---- people ----------------------------------------------------------------------------

function People({ world, onChange }: { world: WorldDetail; onChange: () => void }) {
  const [editing, setEditing] = useState<Person | "new" | null>(null);
  return (
    <section>
      <div className="section-head">
        <h3>Everyone in this world</h3>
        <Button icon="plus" onClick={() => setEditing("new")}>
          Add a person
        </Button>
      </div>
      {world.people.length === 0 ? (
        <div className="empty">
          <p>Nobody lives here yet. Add the character you'll play, and whoever they'll meet first.</p>
        </div>
      ) : (
        <div className="card-list">
          {world.people.map((p) => (
            <button key={p.id} type="button" className="list-row" onClick={() => setEditing(p)}>
              <Portrait name={p.name} size={38} />
              <div className="list-row-main">
                <div className="list-row-title">
                  {p.name}
                  {p.role === "player" && <span className="badge badge-accent">You can play them</span>}
                </div>
                <div className="list-row-sub">{p.summary || "No description yet."}</div>
              </div>
              <Icon name="pencil" />
            </button>
          ))}
        </div>
      )}
      {editing && (
        <PersonForm
          worldId={world.id}
          existing={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChange();
          }}
        />
      )}
    </section>
  );
}

// ---- places ----------------------------------------------------------------------------

function Places({ world, onChange }: { world: WorldDetail; onChange: (w: WorldDetail) => void }) {
  const [editing, setEditing] = useState<Place | "new" | null>(null);
  return (
    <section>
      <div className="section-head">
        <h3>Places the narrator knows</h3>
        <Button icon="plus" onClick={() => setEditing("new")}>
          Add a place
        </Button>
      </div>
      {world.places.length === 0 ? (
        <div className="empty">
          <p>No places yet. A scene can still happen anywhere you name.</p>
        </div>
      ) : (
        <div className="card-list">
          {world.places.map((p) => (
            <button key={p.id} type="button" className="list-row" onClick={() => setEditing(p)}>
              <Icon name="pin" size={20} />
              <div className="list-row-main">
                <div className="list-row-title">
                  {p.name}
                  {p.area && <span className="fine"> in {p.area}</span>}
                </div>
                <div className="list-row-sub">{p.description || "No description yet."}</div>
              </div>
              <Icon name="pencil" />
            </button>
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
        />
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
}: {
  worldId: string;
  /** The parts of the world already in use, offered while typing. */
  areas: string[];
  existing?: Place;
  onSaved: (w: WorldDetail) => void;
  onClose: () => void;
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
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = name !== world.name || premise !== world.premise || style !== world.style;

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onChange(await api.updateWorld(world.id, { name, premise, style }));
      setSaved(true);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <form className="form card" onSubmit={(e) => void save(e)} onChange={() => setSaved(false)}>
        <Field label="Name">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
        </Field>
        <Field label="What is this world" hint="The narrator reads this before every reply, in every story set here.">
          <textarea value={premise} onChange={(e) => setPremise(e.target.value)} rows={6} />
        </Field>
        <Field label="How it should be written">
          <textarea value={style} onChange={(e) => setStyle(e.target.value)} rows={4} />
        </Field>
        {error && <Notice>{error}</Notice>}
        <div className="row">
          <Button look="primary" type="submit" disabled={busy || !changed || !name.trim()}>
            Save changes
          </Button>
          {saved && !changed && (
            <span className="row muted" style={{ gap: "0.35rem" }}>
              <Icon name="check" /> Saved
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
