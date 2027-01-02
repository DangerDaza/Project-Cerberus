// A person's page, laid out as the Character Workshop of the owner's own
// extension is: their portrait fills one side with their name on it, and what
// they are is on tabs beside it.
//
// The tabs are two short rows. "Who they are" is what you write about them,
// and is saved with Save. "In the story" is what the story has made of them:
// their tags, what they have, what is owed, what is remembered. Each of those
// saves as it is changed. On a narrow screen the rows are a list of their own,
// each part with a line of what is in it, and a part opens in its place.

import { Fragment, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { readableOn } from "../../shared/personcolour.ts";
import { personFileName, pngWithCard } from "../../shared/personfile.ts";
import type { Arc, Cover } from "../../shared/rules.ts";
import type { WorldNow } from "../../shared/tracker.ts";
import type { Person, PersonInput, WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { PersonWays } from "../fresh/PersonWays.tsx";
import { PortraitMaker } from "../pictures/PortraitMaker.tsx";
import { asPng, Face, shrinkPicture } from "../pictures.tsx";
import { CoversEditor } from "../play/Covers.tsx";
import { PhasesEditor } from "../play/Phases.tsx";
import { Button, Field, Modal, Notice } from "../ui.tsx";
import { PersonVoiceField } from "../voice/VoicePicker.tsx";
import { useVoices } from "../voice/store.ts";
import { href, useApp } from "../App.tsx";
import { useLayers } from "../leaving.tsx";
import { useNarrow } from "../narrow.ts";
import { PersonInventory, PersonKnives, PersonMemory, PersonQuests, PersonTags, PersonWord, playedIn, usePersonCounts, type StoryCounts, type StoryTab } from "./PersonStory.tsx";
import { ColourPick, personColour, usePeopleColour } from "./ColourPick.tsx";
import { Between } from "./Between.tsx";
import { PersonBooks } from "./PersonBooks.tsx";

export type PersonTab = "identity" | "appearance" | "dialogue" | "description" | "voice" | "attributes" | "secrets" | "between" | StoryTab;
type Tab = PersonTab;

/** A tab: its word, and the line that says what is in it where the tabs are a list. */
interface TabWord {
  id: Tab;
  word: string;
  about: string;
}

/** What you write about them. */
const WHO: TabWord[] = [
  { id: "identity", word: "Identity", about: "Their name, what they want and what they will not do." },
  { id: "appearance", word: "Appearance", about: "Their portrait, their colour and how they look." },
  { id: "dialogue", word: "Dialogue", about: "How they talk, and a few lines as they would say them." },
  { id: "description", word: "Description", about: "Anything else the narrator should know, and their lorebooks." },
  { id: "voice", word: "Voice", about: "Who reads their lines aloud." },
  { id: "attributes", word: "Attributes", about: "Their class, level and sheet." },
  { id: "secrets", word: "Secrets and Knives", about: "What is hidden about them, and what could be turned against them." },
];

/** What the story has made of them. */
const STORY: TabWord[] = [
  { id: "tags", word: "Tags", about: "What they are under now: hurt, jealous, afraid." },
  { id: "inventory", word: "Inventory", about: "What they wear, carry and own." },
  { id: "quests", word: "Quests", about: "What is owed, promised and aimed for." },
  { id: "between", word: "Relationships", about: "How they stand with everyone they know." },
  { id: "memory", word: "Memory", about: "Every note about them, what they told you and what they know." },
  { id: "word", word: "Reputation", about: "What people have heard of what they did." },
];

/** Every tab there is, for reading one out of an address. */
export const PERSON_TABS: readonly Tab[] = [...WHO, ...STORY].map((t) => t.id);

/** The number a tab of the story carries: how much is in it. */
const countOf = (id: Tab, counts: StoryCounts): number | undefined => (id === "tags" || id === "inventory" || id === "quests" || id === "memory" ? counts[id] : undefined);

const EMPTY_PERSON: PersonInput = {
  name: "",
  role: "cast",
  summary: "",
  look: "",
  voice: "",
  sampleLines: "",
  want: "",
  refuses: "",
  notes: "",
  privateNotes: "",
};

export function PersonForm({
  worldId,
  world,
  storyId = null,
  existing,
  preset,
  presetPicture,
  said,
  attributes,
  startAt,
  told,
  onSaved,
  onClose,
  onDelete,
}: {
  worldId: string;
  /** The world they are in, where the page was opened from its list of characters: the row "In the story" is only there. */
  world?: WorldDetail;
  /** The story the page was opened in. Its tabs then speak of that story; without one, of every story. */
  storyId?: number | null;
  /** The page opens at what they told you, under Memory. */
  told?: boolean;
  existing?: Person;
  /** In a world played by the rule book: their class, their sheet and what they carry. */
  attributes?: ReactNode;
  /** The tab it opens on. Read once: afterwards only a press changes tabs. */
  startAt?: Tab | undefined;
  preset?: Partial<PersonInput>;
  /** A picture that came with the preset, already made small. It is saved with the rest unless another is chosen. */
  presetPicture?: Blob;
  /** Things to say above the form about where its words came from. */
  said?: string[];
  /** Called with the saved person once the world has them. */
  onSaved: (person: Person) => void;
  onClose: () => void;
  /** Given where this person can be deleted from: asks first, so nothing is deleted by pressing it. */
  onDelete?: () => void;
}) {
  const [p, setP] = useState<PersonInput>({ ...EMPTY_PERSON, ...preset, ...(existing ?? {}) });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Their picture is chosen here and saved with the rest: a file to put in its place, "none" to take it away, or null to leave it.
  const [picture, setPicture] = useState<{ file: Blob; shown: string } | "none" | null>(() =>
    presetPicture ? { file: presetPicture, shown: URL.createObjectURL(presetPicture) } : null,
  );
  const [reading, setReading] = useState(false);
  const chooser = useRef<HTMLInputElement>(null);
  const shownPicture = picture && picture !== "none" ? picture.shown : null;
  useEffect(() => {
    if (!shownPicture) return;
    return () => URL.revokeObjectURL(shownPicture);
  }, [shownPicture]);
  const hasPicture = picture === null ? !!existing?.picture : picture !== "none";
  async function choosePicture(file: Blob | undefined): Promise<void> {
    if (!file) return;
    setReading(true);
    setError(null);
    try {
      const small = await shrinkPicture(file);
      setPicture({ file: small, shown: URL.createObjectURL(small) });
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setReading(false);
      if (chooser.current) chooser.current.value = "";
    }
  }
  const set = <K extends keyof PersonInput>(key: K, value: PersonInput[K]): void => setP((old) => ({ ...old, [key]: value }));
  // Their phases, if they have any you can see. Kept apart from the card: they save by themselves.
  const [arc, setArc] = useState<Arc | undefined>(undefined);
  const [writingPhases, setWritingPhases] = useState(false);
  const existingId = existing?.id;
  useEffect(() => {
    if (existingId === undefined) return;
    let gone = false;
    void api
      .arcs(worldId)
      .then((r) => {
        if (!gone) setArc(r.arcs.find((a) => a.personId === existingId));
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [worldId, existingId]);
  // What they hide, if it is something you wrote. It saves by itself too.
  const [covers, setCovers] = useState<Cover[]>([]);
  const [writingCovers, setWritingCovers] = useState(false);
  useEffect(() => {
    if (existingId === undefined) return;
    let gone = false;
    void api
      .covers(worldId)
      .then((r) => {
        if (!gone) setCovers(r.covers.filter((c) => c.personId === existingId));
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [worldId, existingId]);
  const saveCovers = async (work: () => Promise<{ covers: Cover[] }>): Promise<boolean> => {
    try {
      setCovers((await work()).covers.filter((c) => c.personId === existingId));
      setError(null);
      return true;
    } catch (err) {
      setError(messageOf(err));
      return false;
    }
  };
  const savePhases = async (work: () => Promise<{ arcs: Arc[] }>): Promise<boolean> => {
    try {
      setArc((await work()).arcs.find((a) => a.personId === existingId));
      setError(null);
      return true;
    } catch (err) {
      setError(messageOf(err));
      return false;
    }
  };

  // Their name on the portrait is in their own colour, where the story is in colour at all.
  const colours = usePeopleColour();
  const nameColour = !colours.on ? null : p.colour ? readableOn(p.colour, colours.theme.ground) : existing ? colours.of({ ...existing, colour: "" }) : null;
  const voices = useVoices();
  const noVoices = voices !== null && voices.services.length === 0;
  const { app } = useApp();
  const cast = existing?.role === "cast";
  /** The row "In the story" is there for someone the world already has, where the page knows the world. */
  const inStory = existing !== undefined && world !== undefined;
  const who = WHO.filter(({ id }) => (id !== "secrets" || cast || inStory) && (id !== "attributes" || attributes !== undefined));
  const story = STORY.filter(
    ({ id }) => (id === "between" ? cast : inStory) && (id !== "word" || (app.word && world !== undefined && existing !== undefined && playedIn(world, existing.id, storyId).length > 0)),
  );
  const tabs = [...who, ...story];
  // Which tab is open. Every tab stays on the page, so nothing typed on one is lost by looking at another.
  const [tab, setTab] = useState<Tab>(() => (startAt && tabs.some((t) => t.id === startAt) ? startAt : "identity"));
  /** The tabs of the story that have been looked at. One is only read once it is opened. */
  const [opened, setOpened] = useState<ReadonlySet<Tab>>(() => new Set([tab]));
  // On a narrow screen the tabs are a list of their own, and a part opens in its place. Someone new has no list: their form is open.
  const narrow = useNarrow();
  const [listing, setListing] = useState(() => existing !== undefined && startAt === undefined);
  const listed = narrow && listing && existing !== undefined;
  const away = narrow && !listing && existing !== undefined;
  // Back, there, leads from a part to the list before it leaves the page.
  useLayers(away ? 1 : 0, () => setListing(true));
  const open = (id: Tab): void => {
    setTab(id);
    setOpened((old) => (old.has(id) ? old : new Set(old).add(id)));
    setListing(false);
  };
  const { counts, again } = usePersonCounts(inStory ? world : undefined, existing?.id, storyId);
  // What the scene tracker has of them now, under their name, while the page lies over a story.
  const [now, setNow] = useState<WorldNow | null>(null);
  useEffect(() => {
    if (!inStory || storyId === null) return;
    let gone = false;
    api
      .worldNow(worldId, storyId)
      .then((n) => !gone && setNow(n))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [inStory, worldId, storyId]);
  const lines = now?.here.people.find((x) => x.personId === existing?.id)?.lines;
  const doing = [lines?.doing?.text, lines?.look?.text, lines?.seems?.text].map((t) => t?.trim()).filter(Boolean);
  const ids = useId();
  const tabRow = useRef<HTMLDivElement>(null);
  const panel = (id: Tab, ...children: ReactNode[]): ReactNode => (
    <div key={id} role="tabpanel" id={`${ids}-${id}`} aria-labelledby={`${ids}-tab-${id}`} className="workshop-pane" hidden={tab !== id} data-pane={id}>
      {children.map((child, i) => (
        <Fragment key={i}>{child}</Fragment>
      ))}
    </div>
  );
  /** A tab of the story: read when it is first opened, and saved as it is changed, so nothing in it is ever lost by closing. */
  const storyPanel = (id: Tab, body: () => ReactNode): ReactNode =>
    tabs.some((t) => t.id === id) && (
      <div key={id} role="tabpanel" id={`${ids}-${id}`} aria-labelledby={`${ids}-tab-${id}`} className="workshop-pane" hidden={tab !== id} data-pane={id} data-saved-at-once>
        {opened.has(id) && body()}
      </div>
    );
  /** The arrow keys go along the tabs, as they do on any row of tabs. */
  function alongTabs(e: KeyboardEvent): void {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const at = tabs.findIndex(({ id }) => id === tab);
    const next = tabs[(at + by + tabs.length) % tabs.length]!.id;
    open(next);
    tabRow.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus({ preventScroll: true });
  }
  /** One row of tabs under its name. The name is only there once there are two rows. */
  const row = (name: string, list: TabWord[]): ReactNode =>
    list.length > 0 && (
      <div className="workshop-row" data-row={name}>
        {story.length > 0 && (
          <p className="workshop-row-name" id={`${ids}-row-${name.length}`}>
            {name}
          </p>
        )}
        <div className="workshop-tabs" role="tablist" aria-label={story.length > 0 ? name : "Parts of this person"}>
          {list.map(({ id, word, about }) => {
            const count = countOf(id, counts);
            return (
              <button
                key={id}
                type="button"
                role="tab"
                id={`${ids}-tab-${id}`}
                aria-selected={tab === id}
                aria-controls={`${ids}-${id}`}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => open(id)}
                data-tab={id}
              >
                <span className="tab-word">{word}</span>
                {count !== undefined && (
                  <span className="tab-count" data-count={id}>
                    {count}
                  </span>
                )}
                <span className="tab-about" aria-hidden="true">
                  {about}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      let saved: Person | undefined;
      if (existing) saved = (await api.updatePerson(worldId, existing.id, p)).people.find((x) => x.id === existing.id);
      else saved = (await api.createPerson(worldId, p)).person;
      if (saved && picture !== null) {
        const id = saved.id;
        const world = picture === "none" ? await api.clearPicture(worldId, id) : await api.setPicture(worldId, id, picture.file);
        saved = world.people.find((x) => x.id === id) ?? saved;
      }
      if (saved) onSaved(saved);
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }

  /** Hands them to the browser as a file, as they were last saved. */
  async function saveFile(person: Person): Promise<void> {
    setError(null);
    try {
      const { card, picture: pictured } = await api.personFile(worldId, person.id);
      const bytes = pictured ? pngWithCard(await asPng(api.pictureUrl(worldId, person)), card) : new TextEncoder().encode(JSON.stringify(card, null, 2));
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: pictured ? "image/png" : "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = personFileName(person.name, pictured);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  const stagePicture = picture === null ? undefined : picture === "none" ? null : picture.shown;

  return (
    <Modal
      title={existing ? existing.name : "A new person"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="person-form" disabled={saving || !p.name.trim()}>
            {saving ? "Saving…" : "Save"}
          </Button>
          {existing && (
            <Button onClick={() => void saveFile(existing)} title="A character card with everything on these pages as last saved, secrets too. Your own notes, their rule book sheet and what your stories did to them stay out.">
              Export as a file
            </Button>
          )}
          {existing && onDelete && <Button onClick={onDelete}>Delete this person</Button>}
        </>
      }
    >
      <div className="workshop" data-in-colour={colours.on ? "" : undefined}>
        <aside className="workshop-stage" data-stage>
          <Face worldId={worldId} person={existing} name={p.name || "?"} src={stagePicture} />
          <div className="workshop-stage-words">
            <p className="workshop-name" style={nameColour ? personColour(nameColour) : undefined}>
              {p.name || "No name yet"}
            </p>
            <p className="workshop-role">{p.role === "player" ? "You can play them" : "Played by the narrator"}</p>
            {p.summary && <p className="workshop-line">{p.summary}</p>}
            {doing.length > 0 && (
              <p className="workshop-line workshop-now" data-person-now>
                Now: {doing.join(" ")}
              </p>
            )}
          </div>
        </aside>
        <div className="workshop-editor" data-at={listed ? "list" : away ? "part" : undefined}>
          {away && (
            <button type="button" className="workshop-all" onClick={() => setListing(true)} data-all-parts>
              <span aria-hidden="true">‹ </span>All of {existing.name}
            </button>
          )}
          <div ref={tabRow} className="workshop-rows" onKeyDown={alongTabs}>
            {row("Who they are", who)}
            {row("In the story", story)}
          </div>
          {said && said.length > 0 && (
            <Notice kind="info">
              <div data-card-said>
                {said.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </Notice>
          )}

          <form id="person-form" className="workshop-form" onSubmit={(e) => void save(e)}>
          {panel(
            "identity",
            <>
              <Field label="Name">
                <input type="text" value={p.name} onChange={(e) => set("name", e.target.value)} maxLength={80} required autoFocus={!existing} />
              </Field>
              <Field label="Who are they in the world">
                <select value={p.role} onChange={(e) => set("role", e.target.value as PersonInput["role"])}>
                  <option value="cast">Someone the narrator plays</option>
                  <option value="player">A character you can play</option>
                </select>
              </Field>
              <Field label="In one line" hint="Shown in lists, and all the narrator knows about them until they join a story.">
                <input type="text" value={p.summary} onChange={(e) => set("summary", e.target.value)} maxLength={300} />
              </Field>
              <Field label="What they want">
                <textarea value={p.want} onChange={(e) => set("want", e.target.value)} rows={3} />
              </Field>
              <Field label="What they will not do">
                <textarea value={p.refuses} onChange={(e) => set("refuses", e.target.value)} rows={3} />
              </Field>
            </>,
          )}
          {panel(
            "appearance",
            <>
              <div className="field" role="group" aria-label="Picture">
                <span className="field-label">Portrait</span>
                <div className="row">
                  <Button onClick={() => chooser.current?.click()} disabled={reading}>
                    {reading ? "Reading the file…" : hasPicture ? "Choose another picture" : "Choose a picture"}
                  </Button>
                  {hasPicture && <Button onClick={() => setPicture("none")}>Take the picture away</Button>}
                </div>
                <span className="field-hint">Shown on their tile, here, and beside what they say in a story. It is saved with the rest when you press Save.</span>
                <input
                  ref={chooser}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="Picture file"
                  onChange={(e) => void choosePicture(e.target.files?.[0])}
                />
                <PortraitMaker look={p.look} summary={p.summary} name={p.name} onUse={choosePicture} />
              </div>
              <ColourPick value={p.colour ?? ""} personId={existing?.id} name={p.name} onPick={(hex) => set("colour", hex)} />
              <Field label="How they look">
                <textarea value={p.look} onChange={(e) => set("look", e.target.value)} rows={6} />
              </Field>
            </>,
          )}
          {panel(
            "dialogue",
            <>
              <Field label="How they talk">
                <textarea value={p.voice} onChange={(e) => set("voice", e.target.value)} rows={5} />
              </Field>
              <Field label="A few lines in their voice" hint="For the sound of them only. The narrator is told not to reuse these word for word.">
                <textarea value={p.sampleLines} onChange={(e) => set("sampleLines", e.target.value)} rows={7} />
              </Field>
              {existing && existing.role === "cast" && <PersonWays worldId={worldId} personId={existing.id} />}
            </>,
          )}
          {panel(
            "description",
            <>
              <Field label="Anything else the narrator should know">
                <textarea value={p.notes} onChange={(e) => set("notes", e.target.value)} rows={10} />
              </Field>
              <PersonBooks worldId={worldId} personId={existing?.id} />
              <Field label="Your own notes" hint="Never sent to any AI.">
                <textarea value={p.privateNotes} onChange={(e) => set("privateNotes", e.target.value)} rows={4} />
              </Field>
            </>,
          )}
          {existing && existing.role === "cast" && panel("between", <Between worldId={worldId} personId={existing.id} name={existing.name} />)}
          {attributes !== undefined && panel("attributes", attributes)}
          {panel(
            "voice",
            !existing ? (
              <p className="muted">Save them first. Then you can give them a voice of their own.</p>
            ) : noVoices ? (
              <p className="muted">
                No voice service is set up, so nothing is read aloud. <a href={href.settings("voices")}>Set one up in Settings</a>
              </p>
            ) : (
              <PersonVoiceField worldId={worldId} personId={existing.id} />
            ),
          )}
          </form>
          {tabs.some((t) => t.id === "secrets") &&
            existing &&
            panel(
              "secrets",
              cast && (
                <div className="field">
                  <span className="field-label">Phases</span>
                  <div className="row">
                    <span className="muted">
                      {arc ? `${arc.phases.length} phases. Now in "${arc.phases[arc.current]?.name ?? ""}".` : "None. They stay who this page says they are for the whole story."}
                    </span>
                    <Button onClick={() => setWritingPhases(true)}>{arc ? "Edit phases" : "Write phases"}</Button>
                  </div>
                </div>
              ),
              cast && (
                <div className="field">
                  <span className="field-label">What they hide</span>
                  <div className="row">
                    <span className="muted">
                      {covers.length > 0
                        ? `${covers.length === 1 ? "One thing" : `${covers.length} things`}, each with the answer they give instead.`
                        : "Nothing. They answer everything as this page says."}
                    </span>
                    <Button onClick={() => setWritingCovers(true)}>{covers.length > 0 ? "Edit what they hide" : "Give them something to hide"}</Button>
                  </div>
                </div>
              ),
              world && opened.has("secrets") && (
                <div data-saved-at-once>
                  <PersonKnives world={world} person={existing} onChanged={again} />
                </div>
              ),
            )}
          {world && existing && (
            <>
              {storyPanel("tags", () => (
                <PersonTags worldId={worldId} person={existing} storyId={storyId} onChanged={again} />
              ))}
              {storyPanel("inventory", () => (
                <PersonInventory world={world} person={existing} byBook={attributes !== undefined} onChanged={again} />
              ))}
              {storyPanel("quests", () => (
                <PersonQuests world={world} person={existing} storyId={storyId} count={counts.quests} onChanged={again} />
              ))}
              {storyPanel("memory", () => (
                <PersonMemory world={world} person={existing} storyId={storyId} told={told === true} onChanged={again} />
              ))}
              {storyPanel("word", () => (
                <PersonWord world={world} person={existing} storyId={storyId} />
              ))}
            </>
          )}
          {error && <Notice>{error}</Notice>}
        </div>
      </div>
      {writingCovers && existing && (
        <CoversEditor
          person={existing}
          existing={covers}
          onClose={() => setWritingCovers(false)}
          onSave={(list, skill) => saveCovers(() => api.setCovers(worldId, existing.id, list, skill))}
        />
      )}
      {writingPhases && existing && (
        <PhasesEditor
          person={existing}
          existing={arc?.phases}
          onClose={() => setWritingPhases(false)}
          onSave={(phases) => savePhases(() => api.setPhases(worldId, existing.id, phases))}
          onClear={arc ? () => savePhases(() => api.removePhases(worldId, existing.id)) : undefined}
        />
      )}
    </Modal>
  );
}
