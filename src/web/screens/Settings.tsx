// Settings: which AIs Cerberus can reach, and which one does each job.

import { SibylJobForm } from "../sibyl/SibylJobForm.tsx";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type {
  ConnectionInfo,
  ConnectionTestResult,
  Effort,
  FullScenes,
  HeadJob,
  NarratorJob,
  NoteTakerJob,
  TrackerJob,
} from "../../shared/types.ts";
import { HEAD_LABEL, type HeadName } from "../../shared/rules.ts";
import type { PretendJob } from "../../shared/world.ts";
import { api, messageOf, thePc } from "../api.ts";
import { useApp, href } from "../App.tsx";
import { ConnectionForm, FailureView, kindLabel, PRESETS, type ConnectionPreset } from "../forms.tsx";
import { dollars, seconds } from "../lib.ts";
import { Button, Field, Modal, Notice, Spinner } from "../ui.tsx";
import { BackupsSection, KeyLockNote } from "./Backups.tsx";
import { ContextFields } from "./ContextFields.tsx";
import { ComfortSection } from "./Comfort.tsx";
import { LookSection } from "./Look.tsx";
import { StoryLookSection } from "./StoryLook.tsx";
import { ModelField, useModels } from "./ModelField.tsx";
import { MeaningSection } from "./Meaning.tsx";
import { PresetsSection } from "./Presets.tsx";
import { AiSwitchesSection } from "./AiSwitches.tsx";
import { PromptsSection } from "./Prompts.tsx";
import { RemoteSection } from "./Remote.tsx";
import { ServicesSection } from "./Services.tsx";
import { CoreSection } from "./Core.tsx";
import { ExtensionsSection } from "./Extensions.tsx";
import { UpdateSection } from "./Update.tsx";
import { PicturesSection } from "./Pictures.tsx";
import { EFFORTS, FULL_SCENES } from "../../shared/choices.ts";
import { ThinkingForm } from "./Thinking.tsx";
import { VoicesSection } from "./Voices.tsx";
import { groupsFor, partIn, SETTINGS_HALVES } from "./settingsOrder.ts";
import { SettingsWorld } from "./SettingsWorld.tsx";
import { HeadsAwake, HeadsInStory } from "./Heads.tsx";
import { FoundInSettings, showSetting } from "./SettingsSearch.tsx";
import type { Setting } from "./settingsSearch.ts";
import { STEP_LIMITS } from "../../shared/between.ts";
import { LengthField } from "./LengthField.tsx";
import { PromptLogSection } from "./PromptLog.tsx";
import { takeToPart } from "../comfort.ts";

/** The part of Settings that is open. Every part stays loaded, so what is half typed in one is still there when you come back to it. */
const OpenPart = createContext("");

/** One part of Settings, shown while it is the one picked in the column. */
function Part({ id, children }: { id: string; children: ReactNode }) {
  return <div hidden={useContext(OpenPart) !== id}>{children}</div>;
}

/**
 * The part the address names ("#/settings/voices"), or null when it is
 * Settings itself. It follows the address, except on the way out: the page
 * stays as it is while the red crosses it.
 */
function usePartInAddress(base: string): string | null {
  const [part, setPart] = useState(() => partIn(window.location.hash));
  useEffect(() => {
    const onHash = (): void => {
      const { hash } = window.location;
      if (hash === base || hash.startsWith(`${base}/`)) setPart(partIn(hash));
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [base]);
  return part;
}

export function Settings() {
  const { app, setApp, refreshApp } = useApp();
  const [adding, setAdding] = useState<ConnectionPreset | "choose" | null>(null);
  const [editing, setEditing] = useState<ConnectionInfo | null>(null);
  const [removing, setRemoving] = useState<ConnectionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  // True on a phone or any other device than the PC Cerberus runs on.
  const away = app.door === "outside";
  // Settings is a page of its own, and one of a story's pages. Each part has an address under whichever it is.
  const base = href.settings();
  const groups = groupsFor(away);
  const named = usePartInAddress(base);
  const part = named;
  // With no part named, a wide screen shows one beside the column, and a narrow one shows the column alone.
  // It is the first, or the way to connect an AI while there is none.
  const open = part ?? (app.connections.length === 0 ? "connections" : groups[0]!.parts[0]![0]);
  // The groups that show their parts. The one with the part that is open always begins open, and none shuts by itself.
  const groupOf = (id: string): string => groups.find((g) => g.parts.some(([p]) => p === id))!.id;
  const [shown, setShown] = useState<readonly string[]>(() => (part ? [groupOf(part)] : []));
  useEffect(() => {
    if (part) setShown((was) => (was.includes(groupOf(part)) ? was : [...was, groupOf(part)]));
    // The groups are the same at every draw but for their names.
  }, [part]);
  const [copied, setCopied] = useState(0);
  const page = useRef<HTMLDivElement>(null);
  const was = useRef(part);
  // In a window too short for the whole column, the word that is open is brought into sight.
  const side = useRef<HTMLDivElement>(null);
  // What is being looked for in Settings. It stays while a part it found is open, so the next one is a press away.
  const [looking, setLooking] = useState("");
  // The setting that was pressed in what the search found, until its part is open.
  const wanted = useRef<Setting | null>(null);
  useEffect(() => {
    const column = side.current;
    const word = column?.querySelector('[aria-current="page"]');
    if (!column || !word) return;
    const past = word.getBoundingClientRect().bottom - column.getBoundingClientRect().bottom;
    if (past > 0) column.scrollTop += past + 40;
  }, [open]);
  useEffect(() => {
    if (was.current === part) return;
    was.current = part;
    setError(null);
    // The browser's own Back can change the part under an open dialog, which would then hold the whole page shut, unseen.
    for (const dialog of page.current?.parentElement?.querySelectorAll("dialog[open]") ?? []) dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    window.scrollTo(0, 0);
    // On a narrow screen the word that was pressed is gone with the column, so the keyboard goes on to the part.
    const at = document.activeElement;
    if (part && at instanceof HTMLElement && at !== document.body && at.offsetParent === null) page.current?.focus();
    // For whoever finds their way without a mouse (Comfort): the keyboard goes to the heading of the part that was opened.
    const opened = part ? document.getElementById(`settings-${part}`) : null;
    if (opened) takeToPart(opened);
    const setting = wanted.current;
    wanted.current = null;
    if (setting && setting.part === part) showSetting(setting);
  }, [part]);

  return (
    <OpenPart.Provider value={open}>
      <main className="settings pressable" data-part={part ?? undefined}>
        <div className="settings-side" ref={side}>
          <div className="page-head">
            <h1>Settings</h1>
          </div>
          <FoundInSettings
            looking={looking}
            onLook={setLooking}
            groups={groups}
            base={base}
            page={page}
            onPick={(setting) => {
              if (setting.part === part) showSetting(setting);
              else wanted.current = setting;
            }}
          />
          <nav className="settings-list" aria-label="Parts of Settings" hidden={looking.trim() !== ""}>
            {SETTINGS_HALVES.map(([half, name]) => (
              <div key={half} className="settings-half" role="group" aria-label={name}>
                <h2>{half === "world" && !app.settingsOf ? "How stories are told" : name}</h2>
                {half === "world" && <SettingsWorld onCopied={() => setCopied((n) => n + 1)} />}
                {groups
                  .filter((g) => g.of === half)
                  .map((g) => {
                    const only = g.parts.length === 1 ? g.parts[0]! : null;
                    const isOpen = shown.includes(g.id);
                    return (
                      <div key={g.id} className="settings-group" data-group={g.id} role="group" aria-label={g.name}>
                        {only ? (
                          <a className="settings-group-name" href={`${base}/${only[0]}`} aria-current={only[0] === open ? "page" : undefined}>
                            {only[1]}
                          </a>
                        ) : (
                          <button
                            type="button"
                            className="settings-group-name"
                            aria-expanded={isOpen}
                            data-has-open={g.parts.some(([id]) => id === open) || undefined}
                            onClick={() => setShown(isOpen ? shown.filter((x) => x !== g.id) : [...shown, g.id])}
                          >
                            {g.name}
                          </button>
                        )}
                        {!isOpen && <small>{g.about}</small>}
                        {!only && (
                          <div className="settings-parts" hidden={!isOpen}>
                            {g.parts.map(([id, word]) => (
                              <a key={id} href={`${base}/${id}`} aria-current={id === open ? "page" : undefined}>
                                {word}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            ))}
          </nav>
          <p className="fine">
            {away ? "All of it is saved on the PC Cerberus runs on. Nothing is kept on this device." : "All of it is saved on this PC, in the Cerberus data folder."} Cerberus {app.version}. Working title.
          </p>
        </div>

        <div className="page settings-page" ref={page} tabIndex={-1} key={copied}>
          <a className="settings-back" href={base}>
            All settings
          </a>
          {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}

          <Part id="narrator">
            <section className="section" id="settings-narrator">
              <h3>The narrator</h3>
              <NarratorJobForm key={app.connections.length} />
            </section>
          </Part>

          <Part id="thinking">
            <section className="section" id="settings-thinking" data-thinking>
              <h3>Thinking</h3>
              <ThinkingForm />
            </section>
          </Part>

          <Part id="fresh">
            <section className="section" id="settings-fresh" data-fresh>
              <h3>Fresh material</h3>
              <p className="muted">
                An AI that rereads its own stock gesture ten times writes it an eleventh, and telling it not to only brings the gesture's cousin. These two switches work on what the narrator is given
                to work from. Both are off until you switch them on, and neither changes a word of the story as you read it.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.fresh.stock}
                  onChange={(e) => {
                    api
                      .setFresh({ stock: e.target.checked })
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Give each person their own ways of showing a moment</span>
              </label>
              <p className="muted">
                After the first reply someone is in, the note-taker's AI writes a few things only that person would do when they are uneasy, angry, pleased, thinking, holding something back or
                warm toward someone. Before each reply the narrator is handed one for each, the one that has waited longest. You can read and change them on the person's page. One more request
                for each person, once.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.fresh.trim}
                  onChange={(e) => {
                    api
                      .setFresh({ trim: e.target.checked })
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Cut worn phrases from what the narrator rereads</span>
              </label>
              <p className="muted">
                When the narrator has written the same run of words in three replies of a story, that phrase is cut from the copy of the story it is sent, so it stops learning the habit from
                itself. Only narration, never what someone says. No AI is asked anything. Each time a new phrase wears out, one reply costs a little more, because the story so far has to be read
                afresh.
              </p>
            </section>
          </Part>

          <Part id="notes">
            <section className="section" id="settings-notes">
              <h3>The note-taker</h3>
              <NoteTakerJobForm key={app.connections.length} />
            </section>
          </Part>

          <Part id="tracker">
            <section className="section" id="settings-tracker" data-settings="tracker">
              <h3>Scene tracker</h3>
              <TrackerJobForm key={app.connections.length} />
            </section>
          </Part>

          <Part id="links">
            <section className="section" id="settings-links" data-links>
              <h3>Links</h3>
              <p className="muted">
                A world keeps a web of who is what to whom, who belongs where, who has what and who died by whose hand. It is worked out once from what is written about the world, and after each reply
                the note-taker's AI is asked what the reply changed in it: one more small request for each reply. The narrator is told how the people in a scene are tied. The Atlas shows it
                under Relationships, Inventory and Revenge.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.links}
                  onChange={(e) => {
                    api
                      .setLinks(e.target.checked)
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Keep the links of a world</span>
              </label>
            </section>
          </Part>

          <Part id="between">
            <section className="section" id="settings-between" data-settings="between">
              <h3>How people get on</h3>
              <p className="muted">
                Everyone the narrator plays has three numbers for each person they know: familiarity, trust and liking. When a scene ends, the note-taker's AI says how it went for each of them,
                without being told why it is asked, and the app moves the numbers. That is one more small request for each scene. The narrator is told only how each person acts because of it. You see
                the numbers on a person's page, under Relationships.
              </p>
              <label className="check">
                <input type="checkbox" checked={app.between.on} onChange={(e) => void api.setBetween({ on: e.target.checked }).then(() => refreshApp(), (err: unknown) => setError(messageOf(err)))} />
                <span>Keep how people get on</span>
              </label>
              <StepSlider step={app.between.step} on={app.between.on} onSet={(step) => void api.setBetween({ step }).then(() => refreshApp(), (err: unknown) => setError(messageOf(err)))} />
              <p className="fine">A tag can change this for one person. At 1 point, a stranger is familiar after three scenes and close after seven.</p>
            </section>
          </Part>

          <Part id="newcomers">
            <section className="section" id="settings-newcomers" data-newcomers>
              <h3>People the narrator makes up</h3>
              <p className="muted">
                A narrator brings in a ferryman or a neighbour, and by the next scene the world has forgotten them. With this on, someone who is not on a world's list of people and has spoken in
                two replies of a story is kept: they get a page of their own and are a person of that world from then on, in this story and any other. Who they are, how they look and how they
                talk are written from what the story showed. What they want is dealt by the app, and always hangs on someone already in the world, so a newcomer is tied in from the start. You
                can change or delete them like anyone else. One request to the note-taker's AI for each person kept.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.newcomers}
                  onChange={(e) => {
                    api
                      .setNewcomers(e.target.checked)
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Keep the people the narrator makes up</span>
              </label>
            </section>
          </Part>

          <Part id="newplaces">
            <section className="section" id="settings-newplaces" data-newplaces>
              <h3>Places the story makes up</h3>
              <p className="muted">
                A tavern a story makes up joins the world's Places when a scene happens there, or once the story has named it twice. It is written down with what the story showed of it and what it
                lies inside, so that people can live and work there. Undo the reply and the place goes too, unless you have changed it. One you delete stays deleted. This asks no extra request: it
                goes along with Links, and rests while those are off.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.newPlaces}
                  onChange={(e) => {
                    api
                      .setNewPlaces(e.target.checked)
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Keep the places a story makes up</span>
              </label>
            </section>
          </Part>

          <Part id="heads">
            <section className="section" id="settings-heads">
              <h3>The two heads</h3>
              <p className="muted">
                Evil and Chaos change what happens in a story. Neither writes any of it: each is handed things that are already true and says how one of them could arrive now. Only with
                nothing to work from does a head make something up. They think in the background after the notes are taken, so they need the note-taker switched on.
              </p>
              <HeadsAwake />
              <div className="form-two">
                <HeadJobForm head="evil" key={app.connections.length} />
                <HeadJobForm head="chaos" key={app.connections.length} />
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.bargains}
                  onChange={(e) => {
                    api
                      .setBargains(e.target.checked)
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Evil may offer a bargain</span>
              </label>
              <p className="fine">
                When your character loses something that matters, smoke fills the screen and Evil holds out two ways to have it back. Each has a price, and somebody you know pays it. It is rare, you can
                always walk away, and it costs one more request to Evil's AI after a tense reply.
              </p>
              <HeadsInStory open={open === "heads"} />
            </section>
          </Part>

          <Part id="ideas">
            <section className="section" id="settings-ideas" data-ideas>
              <h3>Ideas for what to do next</h3>
              <p className="muted">
                For when you are stuck. With this on, the line you write on gains the word Ideas. Press it and the AI writes three things your character could do now, each a different kind of move, from
                what has happened in the story so far. They open on a page of their own. Press one to put it in your message, change it if you like, and send it yourself: nothing is ever sent for you. It is written by the pretend
                player's AI, which is shown only what you have been shown, so an idea cannot give away what is hidden. Each press is one more request to that AI.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.ideas}
                  onChange={(e) => {
                    api
                      .setIdeas(e.target.checked)
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Offer ideas on the play screen</span>
              </label>
            </section>
          </Part>

          <Part id="word">
            <section className="section" id="settings-word" data-word>
              <h3>Reputation</h3>
              <p className="muted">
                What your character does gets about. With this on, the narrator is told what the people in a scene could have heard of it by now, and who has heard nothing at all. It goes by what
                your stories have shown: how long ago it was, how far off, who was there, and who knows whom. The barman across the river has heard who broke the window. A stranger off the train
                does not even know your name. The Atlas gains a chapter, Reputation, that shows who has heard what, where you can also hush a thing up or let it get about. No AI is asked anything more
                for this. It adds a few lines to what the narrator is sent with a reply.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.word}
                  onChange={(e) => {
                    api
                      .setWord(e.target.checked)
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Let word of my character get about</span>
              </label>
            </section>
          </Part>

          <Part id="days">
            <section className="section" id="settings-days" data-days>
              <h3>Schedules</h3>
              <p className="muted">
                Left to itself, a story leaves its people standing where you last saw them: the smith is at the forge at three in the morning, and whoever you ask for is always in. With this on,
                everyone in a world can have a day of their own, a few lines of where they are and what they are at, hour by hour. The narrator is told who would be where at the story's hour, who
                has somewhere else to be, and that a place is empty at night. It is habit, not fact: what the story shows always wins. The Atlas gains two chapters, Schedules and At this
                hour. No AI is asked anything for this, and it adds a few lines to what the narrator is sent with a reply. You can write the days by hand. If you would rather have them written for
                you, a button on Schedules does it with one request to the note-taker's AI each time you press it.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.days}
                  onChange={(e) => {
                    api
                      .setDays(e.target.checked)
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Let people have a day of their own</span>
              </label>
            </section>
          </Part>

          <Part id="mystery">
            <section className="section" id="settings-mystery">
              <h3>Mystery</h3>
              <p className="muted">
                Something for your character to find out, with its answer settled before anybody goes looking. With this on, the Atlas gains a chapter, Mystery, where you ask for one. The AI that writes the
                story thinks it up out of your world, a second request checks that it holds together, and you are told only the question. The clues are written from the answer. Everything else in the
                story is scenery, and the narrator is told to leave it at that. What the two heads make up is kept true as well. This is the newest part of Cerberus, and the least sure to work.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.truth}
                  onChange={(e) => {
                    api
                      .setTruth(e.target.checked)
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Let a story have a mystery</span>
              </label>
            </section>
          </Part>

          <Part id="tellings">
            <section className="section" id="settings-tellings" data-keep-tellings>
              <h3>The telling you left</h3>
              <p className="muted">
                For trying a different turn from an earlier point without losing the story you have. With this on, take a few turns back with Undo and play on differently, and the turns you left are
                kept: the words Other tellings appear under the line you write on. Press them to see what each holds, and go to one. The telling you were in is kept in its place, so you can go back
                and forth. Only the telling you are in is the story: the notes, the scene tracker and the rest of the world follow it, and nothing is ever told twice. Tellings are kept until the scene ends,
                five at most for a story. Going to one asks the narrator for nothing: the turns come back as they were written.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.keepTellings}
                  onChange={(e) => {
                    api
                      .setKeepTellings(e.target.checked)
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Keep the telling I leave</span>
              </label>
            </section>
          </Part>

          <Part id="leftoff">
            <section className="section" id="settings-leftoff" data-left-off-switch>
              <h3>Where you left off</h3>
              <p className="muted">
                For coming back to a story after days away. With this on, a story you open six hours or more after its last line shows a few quiet lines over the line you write on: how long ago you
                were here, what the scene before this one came to, your own last line, and what is still open. Every one of them is something Cerberus already keeps and shows on a page of its own,
                so no AI is asked for anything and nothing is said that you have not been shown. Hide puts them away until the story has moved on and been left again.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.leftOff}
                  onChange={(e) => {
                    api
                      .setLeftOff(e.target.checked)
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Say where I left off</span>
              </label>
            </section>
          </Part>

          <Part id="seeds">
            <section className="section" id="settings-seeds" data-seeds>
              <h3>World builder</h3>
              <p className="muted">
                A story in an empty world tends to go the same way every time, because the narrator and the two heads have nothing of the world's own to work from. With this on, the Atlas gains the
                chapter World builder. There you say a line or two about the world and press Suggest, and the note-taker's AI writes a few people who want things, places, Knives, chance
                cards and, if you give the world's first day, a plot or two. You read them, change what you like, and tick the ones to keep. Each press is one request to that AI. Nothing is added
                to a world that you did not tick.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={app.seeds}
                  onChange={(e) => {
                    api
                      .setSeeds(e.target.checked)
                      .then(() => refreshApp())
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                />
                <span>Offer to fill in a world</span>
              </label>
            </section>
          </Part>

          <Part id="pretend">
            <section className="section" id="settings-pretend">
              <h3>The pretend player</h3>
              <p className="muted">
                The app can play a second story in a world by itself, to test that what happens in one story reaches another the way it should. The pretend player writes that story's player lines. It
                is told a person, a goal and some habits, and nothing about what is being tested. You start one from a world's page.
              </p>
              <PretendJobForm key={app.connections.length} />
            </section>
          </Part>

          <Part id="switches">
            <AiSwitchesSection />
          </Part>

          <Part id="prompts">
            <PromptsSection />
          </Part>

          <Part id="core">
            <CoreSection open={open === "core"} onChanged={() => void refreshApp()} />
          </Part>

          <Part id="connections">
            <section className="section" id="settings-connections">
              <div className="section-head">
                <h3>AI connections</h3>
                <Button onClick={() => setAdding("choose")}>Add a connection</Button>
              </div>
              {app.connections.length === 0 ? (
                <div className="empty">
                  <p>No AI is connected yet. Cerberus needs one to write the story.</p>
                  <Button look="primary" onClick={() => setAdding("choose")}>
                    Connect an AI
                  </Button>
                </div>
              ) : (
                <div className="card-list">
                  {app.connections.map((c) => (
                    <ConnectionCard
                      key={c.id}
                      connection={c}
                      narrates={app.narrator.connectionId === c.id}
                      onEdit={() => setEditing(c)}
                      onRemove={() => setRemoving(c)}
                    />
                  ))}
                </div>
              )}
              <KeyLockNote again={app.connections} />
            </section>
          </Part>

          <Part id="look">
            <section className="section" id="settings-look">
              <h3>The look</h3>
              <LookSection />
            </section>
          </Part>

          <Part id="story">
            <section className="section" id="settings-story">
              <h3>The story page</h3>
              <StoryLookSection />
            </section>
          </Part>

          <Part id="comfort">
            <section className="section" id="settings-comfort">
              <h3>Comfort</h3>
              <ComfortSection />
            </section>
          </Part>

          <Part id="presets">
            <PresetsSection />
          </Part>

          <Part id="voices">
            <section className="section" id="settings-voices">
              <h3>Voices</h3>
              <VoicesSection />
            </section>
          </Part>

          <Part id="pictures">
            <section className="section" id="settings-pictures">
              <h3>Pictures</h3>
              <PicturesSection />
            </section>
          </Part>

          <Part id="meaning">
            <section className="section" id="settings-meaning">
              <h3>Search by meaning</h3>
              <MeaningSection />
            </section>
          </Part>

          <Part id="sibyl">
            <section className="section" id="settings-sibyl" data-settings="sibyl">
              <h3>Sibyl</h3>
              <SibylJobForm key={app.connections.length} />
            </section>
          </Part>

          <Part id="extensions">
            <ExtensionsSection open={open === "extensions"} onChanged={() => void refreshApp()} />
          </Part>

          <Part id="log">
            <PromptLogSection open={open === "log"} />
          </Part>

          <Part id="backups">
            <section className="section" id="settings-backups">
              <h3>Backups</h3>
              <BackupsSection />
            </section>
          </Part>

          <Part id="devices">
            <section className="section" id="settings-devices">
              <h3>Playing from other devices</h3>
              {away && (
                <div className="card">
                  <p>You are playing from another device than the PC Cerberus runs on. What you change here is changed there.</p>
                  <p>
                    <Button
                      onClick={() => {
                        api
                          .logout()
                          .then(() => refreshApp())
                          .catch((err: unknown) => setError(messageOf(err)));
                      }}
                    >
                      Sign out on this device
                    </Button>
                  </p>
                </div>
              )}
              <RemoteSection />
            </section>
          </Part>

          <Part id="services">
            <section className="section" id="settings-services">
              <h3>Running in the background</h3>
              <ServicesSection />
            </section>
          </Part>

          <Part id="update">
            <section className="section" id="settings-update">
              <h3>Update</h3>
              <UpdateSection away={away} />
            </section>
          </Part>

          <Part id="report">
            <section className="section" id="settings-report">
              <h3>Report a bug</h3>
              <p className="muted">
                Makes a text file that says which Cerberus this is, which pieces are on and how everything is set. Add what went wrong at the top, and send the file along. It never holds a key, a
                story, a world, a person, or anything else you wrote, so it can be posted where others read it.
              </p>
              <a className="btn" href={api.bugReportUrl()} download>
                Make a bug report
              </a>
            </section>
          </Part>

          <Part id="spent">
            <section className="section" id="settings-spent">
              <h3>Spent so far</h3>
              <div className="card">
                <p>
                  <b>{dollars(app.totalCostUsd)}</b> <span className="muted">estimated, across every story.</span>
                </p>
                <p className="fine">
                  Worked out from Anthropic's public prices for each reply's tokens. A subscription or a proxy is billed
                  differently, and replies from AIs whose prices Cerberus doesn't know are not counted.
                </p>
              </div>
            </section>
          </Part>

        </div>

        {adding === "choose" && (
          <Modal title="Connect an AI" onClose={() => setAdding(null)}>
            <div className="choice-grid">
              {PRESETS.map((c) => (
                <button key={c.id} type="button" className="choice" onClick={() => setAdding(c.preset)}>
                  <strong>{c.title}</strong>
                  <span>{c.blurb}</span>
                </button>
              ))}
            </div>
          </Modal>
        )}
        {adding && adding !== "choose" && (
          <ConnectionForm
            preset={adding}
            onClose={() => setAdding(null)}
            onSaved={(next) => {
              setApp(next);
              setAdding(null);
            }}
          />
        )}
        {editing && (
          <ConnectionForm
            existing={editing}
            onClose={() => setEditing(null)}
            onSaved={(next) => {
              setApp(next);
              setEditing(null);
            }}
          />
        )}
        {removing && (
          <Modal
            title={`Delete ${removing.name}?`}
            onClose={() => setRemoving(null)}
            footer={
              <>
                <Button onClick={() => setRemoving(null)}>Keep it</Button>
                <Button
                  look="danger"
                  onClick={() => {
                    const id = removing.id;
                    setRemoving(null);
                    api
                      .deleteConnection(id)
                      .then(setApp)
                      .catch((err: unknown) => setError(messageOf(err)));
                  }}
                >
                  Delete the connection
                </Button>
              </>
            }
          >
            <p>
              The connection and its saved key are removed from {thePc()}. Stories written with it are not touched.
              {app.narrator.connectionId === removing.id && " The narrator will have no AI until you choose another."}
            </p>
          </Modal>
        )}
      </main>
    </OpenPart.Provider>
  );
}

function ConnectionCard({
  connection: c,
  narrates,
  onEdit,
  onRemove,
}: {
  connection: ConnectionInfo;
  narrates: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<ConnectionTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(): Promise<void> {
    setTesting(true);
    setTest(null);
    setError(null);
    try {
      setTest(
        await api.testConnection({
          id: c.id,
          name: c.name,
          kind: c.kind,
          baseUrl: c.baseUrl,
          apiKey: "",
          defaultModel: c.defaultModel,
          refusalFallback: c.refusalFallback,
        }),
      );
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setTesting(false);
    }
  }

  const where = c.kind === "standin" ? "No AI behind it" : c.baseUrl || "Anthropic's own service";
  return (
    <div className="card">
      <div className="conn">
        <div className="conn-main">
          <div className="conn-name">
            {c.name}
            <span className="badge">{kindLabel(c.kind)}</span>
            {narrates && <span className="badge badge-accent">Narrator</span>}
          </div>
          <div className="conn-detail">
            {where}
            {c.defaultModel && `, ${c.defaultModel}`}
            {c.hasKey && `, key ${c.keyHint}`}
          </div>
        </div>
        <div className="row">
          <Button small onClick={() => void run()} disabled={testing}>
            {testing ? "Testing…" : "Test"}
          </Button>
          <Button small onClick={onEdit}>
            Change
          </Button>
          <Button small look="danger" onClick={onRemove}>
            Delete
          </Button>
        </div>
      </div>
      {(testing || test || error) && (
        <div className="test-result">
          {testing && (
            <div className="row muted">
              <Spinner label="Testing the connection" /> Asking it for one word…
            </div>
          )}
          {test?.ok && (
            <Notice kind="ok">
              It answered in {seconds(test.ms)} as <b>{test.model}</b>: “{test.sample}”
            </Notice>
          )}
          {test && !test.ok && test.failure && (
            <Notice>
              <FailureView failure={test.failure} />
            </Notice>
          )}
          {error && <Notice>{error}</Notice>}
        </div>
      )}
    </div>
  );
}

function NarratorJobForm() {
  const { app, setApp } = useApp();
  const [job, setJob] = useState<NarratorJob>(app.narrator);
  const [error, setError] = useState<string | null>(null);
  const settings = href.settings();
  const connection = app.connections.find((c) => c.id === job.connectionId);
  const models = useModels(job.connectionId);

  // Two sliders may come to rest in the same moment, before the page is drawn
  // again. Each change goes onto the newest job, and they are sent one by one.
  const newest = useRef(job);
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const effort = useRef(app.narrator.effort);
  effort.current = app.narrator.effort;

  function save(change: Partial<NarratorJob>): void {
    const next = { ...newest.current, ...change };
    newest.current = next;
    setJob(next);
    setError(null);
    sending.current = sending.current
      // How hard it thinks is set in the part after this one, and may have changed since this form was drawn.
      .then(() => api.setNarrator({ ...next, effort: effort.current }))
      .then(setApp)
      .catch((err: unknown) => setError(messageOf(err)));
  }

  if (app.connections.length === 0) {
    return (
      <div className="card muted">
        <p><ConnectFirst />, and it will be given the narrator's job.</p>
      </div>
    );
  }

  const fallbackModel =
    connection?.defaultModel || (connection?.kind === "anthropic" ? "claude-opus-5-6" : connection?.kind === "standin" ? "stand-in" : "");

  return (
    <div className="card form">
      <p className="muted">The narrator writes the story. The two heads have their own choices, under <a href={`${settings}/heads`}>The two heads</a>, and how hard it thinks is under <a href={`${settings}/thinking`}>Thinking</a>.</p>
      <div className="form-two">
        <Field label="Which AI narrates">
          <select
            value={job.connectionId ?? ""}
            onChange={(e) => save({ connectionId: e.target.value === "" ? null : Number(e.target.value), model: "" })}
          >
            {job.connectionId === null && <option value="">Choose a connection</option>}
            {app.connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <ModelField
          value={job.model}
          models={models}
          usual={fallbackModel}
          onPick={(model) => save({ model })}
        />
      </div>
      <LengthField range={job} onPick={(range) => save(range)} />
      <label className="check">
        <input type="checkbox" checked={job.cutEchoes} onChange={(e) => save({ cutEchoes: e.target.checked })} />
        <span>
          Cut a first question that only repeats my words{" "}
          <span className="field-hint">
            You say you want to go to the harbor, and the answer begins “The harbor?”. That opening is taken out before you see it, and the story keeps the reply without it. Every cut is listed in{" "}
            <a href={`${settings}/log`}>The prompt log</a>.
          </span>
        </span>
      </label>
      <Field
        label="Scenes sent word for word"
        hint="Scenes further back are sent as the short account written when each one ended, with the facts that matter recalled from memory. A scene that has no account yet is always sent in full."
      >
        <select value={job.fullScenes} onChange={(e) => save({ fullScenes: e.target.value as FullScenes })}>
          {FULL_SCENES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <ContextFields limits={job} onPick={(change) => save(change)} />
      {error && <Notice>{error}</Notice>}
      <p className="fine">Changes are saved as you make them and apply from the next reply.</p>
    </div>
  );
}

/** The way to the part that has to be done first. */
function ConnectFirst() {
  return <a href={`${href.settings()}/connections`}>Connect an AI</a>;
}

const HEAD_BLURB: Record<HeadName, string> = {
  evil: "Acts when things have gone too well for your character for too long, or when its dice say so. It turns a Knife: something already true about a person that can be used against them.",
  chaos: "Acts when the story has been calm for a while. It brings in luck, good as often as bad, from a chance card or from two unrelated things in memory.",
};

function HeadJobForm({ head }: { head: HeadName }) {
  const { app, setApp } = useApp();
  const [job, setJob] = useState<HeadJob>(app[head]);
  const [error, setError] = useState<string | null>(null);
  const usedId = job.connectionId ?? app.narrator.connectionId;
  const connection = app.connections.find((c) => c.id === usedId);
  const models = useModels(usedId);
  const name = HEAD_LABEL[head];
  /** The save before this one. Each waits for it, so that an older change can never land on a newer one. */
  const before = useRef<Promise<void>>(Promise.resolve());

  function save(next: HeadJob): void {
    setJob(next);
    setError(null);
    before.current = before.current
      .then(() => api.setHead(head, next))
      .then(setApp)
      .catch((err: unknown) => setError(messageOf(err)));
  }

  if (app.connections.length === 0) {
    return (
      <div className="card muted">
        <p><ConnectFirst /> first. {name} uses the narrator's AI unless you choose another.</p>
      </div>
    );
  }

  const sameAsNarrator = usedId === app.narrator.connectionId;
  const fallbackModel =
    (sameAsNarrator && app.narrator.model) ||
    connection?.defaultModel ||
    (connection?.kind === "anthropic" ? "claude-opus-5-6" : connection?.kind === "standin" ? "stand-in" : "");

  return (
    <div className="card form" data-head-job={head}>
      <p className="muted">{HEAD_BLURB[head]}</p>
      <label className="check">
        <input type="checkbox" checked={job.enabled} onChange={(e) => save({ ...job, enabled: e.target.checked })} />
        <span>Let {name} act</span>
      </label>
      <Field label={`Which AI thinks for ${name}`}>
        <select
          value={job.connectionId ?? ""}
          disabled={!job.enabled}
          onChange={(e) => save({ ...job, connectionId: e.target.value === "" ? null : Number(e.target.value), model: "" })}
        >
          <option value="">The same as the narrator</option>
          {app.connections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <ModelField
        value={job.model}
        models={models}
        usual={fallbackModel}
        disabled={!job.enabled}
        onPick={(model) => save({ ...job, model })}
      />
      <Field label="Effort" hint="How hard a Claude model thinks first. Other AIs ignore this.">
        <select value={job.effort} disabled={!job.enabled} onChange={(e) => save({ ...job, effort: e.target.value as Effort })}>
          {EFFORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {error && <Notice>{error}</Notice>}
    </div>
  );
}

function PretendJobForm() {
  const { app, setApp } = useApp();
  const [job, setJob] = useState<PretendJob>(app.pretend);
  const [error, setError] = useState<string | null>(null);
  const usedId = job.connectionId ?? app.narrator.connectionId;
  const connection = app.connections.find((c) => c.id === usedId);
  const models = useModels(usedId);

  function save(next: PretendJob): void {
    setJob(next);
    setError(null);
    api
      .setPretend(next)
      .then(setApp)
      .catch((err: unknown) => setError(messageOf(err)));
  }

  if (app.connections.length === 0) {
    return (
      <div className="card muted">
        <p><ConnectFirst /> first.</p>
      </div>
    );
  }

  const sameAsNarrator = usedId === app.narrator.connectionId;
  const fallbackModel =
    (sameAsNarrator && app.narrator.model) ||
    connection?.defaultModel ||
    (connection?.kind === "anthropic" ? "claude-opus-5-6" : connection?.kind === "standin" ? "stand-in" : "");

  return (
    <div className="card form" data-pretend-job>
      <label className="check">
        <input type="checkbox" checked={job.enabled} onChange={(e) => save({ ...job, enabled: e.target.checked })} />
        <span>Let the app play a second story</span>
      </label>
      <Field label="Which AI plays the pretend player">
        <select
          value={job.connectionId ?? ""}
          disabled={!job.enabled}
          onChange={(e) => save({ ...job, connectionId: e.target.value === "" ? null : Number(e.target.value), model: "" })}
        >
          <option value="">The same as the narrator</option>
          {app.connections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <ModelField
        value={job.model}
        models={models}
        usual={fallbackModel}
        disabled={!job.enabled}
        onPick={(model) => save({ ...job, model })}
      />
      <Field label="Effort" hint="How hard a Claude model thinks first. Other AIs ignore this.">
        <select value={job.effort} disabled={!job.enabled} onChange={(e) => save({ ...job, effort: e.target.value as Effort })}>
          {EFFORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {job.enabled && app.pretendIsNarrator && (
        <Notice kind="info">
          The pretend player is the same AI and model as the narrator. It works, but an AI playing against itself goes easy on itself. A different model here makes a harder test.
        </Notice>
      )}
      {error && <Notice>{error}</Notice>}
    </div>
  );
}

function TrackerJobForm() {
  const { app, setApp } = useApp();
  const [job, setJob] = useState<TrackerJob>(app.tracker);
  const [error, setError] = useState<string | null>(null);
  const notesId = app.noteTaker.connectionId ?? app.narrator.connectionId;
  const usedId = job.connectionId ?? notesId;
  const connection = app.connections.find((c) => c.id === usedId);
  const models = useModels(usedId);

  function save(next: TrackerJob): void {
    setJob(next);
    setError(null);
    api
      .setTracker(next)
      .then(setApp)
      .catch((err: unknown) => setError(messageOf(err)));
  }

  if (app.connections.length === 0) {
    return (
      <div className="card muted">
        <p><ConnectFirst /> first. The scene tracker uses the note-taker's AI unless you choose another.</p>
      </div>
    );
  }

  const sameAsNotes = job.connectionId === null;
  const fallbackModel =
    (sameAsNotes && (app.noteTaker.model || (notesId === app.narrator.connectionId ? app.narrator.model : ""))) ||
    connection?.defaultModel ||
    (connection?.kind === "anthropic" ? "claude-opus-5-6" : connection?.kind === "standin" ? "stand-in" : "");

  return (
    <div className="card form">
      <p className="muted">
        After each reply the scene tracker reads what was just written and brings the scene up to date: how much time went by, where the story is, the weather, who came and went, and what each person
        there is doing, how they look and how they seem. It reports only what changed, each change has to quote the words that show it, and Cerberus throws out a change whose quote isn't really in
        the reply. The clock only ever moves forward. It works in the background, beside the note-taker, and never holds up the story.
      </p>
      <label className="check">
        <input type="checkbox" checked={job.enabled} onChange={(e) => save({ ...job, enabled: e.target.checked })} />
        <span>
          Keep the scene up to date
          <span className="field-hint" style={{ display: "block" }}>
            Switched off, the time, the place and the weather move only when you change them, and people leave only when you say so. The scene tracker reads with the note-taker, so it also rests while
            the note-taker is switched off.
          </span>
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={job.history === true} onChange={(e) => save({ ...job, history: e.target.checked })} />
        <span>
          Show how it came to be so
          <span className="field-hint" style={{ display: "block" }}>
            Adds a section to "Scene tracker": for each person and place of the story, every change the scene tracker wrote down, newest first, with the words that showed it and a way to that line.
            It asks no AI anything, and holds only what the story you are playing has shown.
          </span>
        </span>
      </label>
      <div className="form-two">
        <Field label="Which AI keeps track">
          <select
            value={job.connectionId ?? ""}
            disabled={!job.enabled}
            onChange={(e) => save({ ...job, connectionId: e.target.value === "" ? null : Number(e.target.value), model: "" })}
          >
            <option value="">The same as the note-taker</option>
            {app.connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <ModelField
          value={job.model}
          models={models}
          usual={fallbackModel}
          hint="A smaller model such as claude-haiku-5-5 is cheaper and often enough."
          disabled={!job.enabled}
          onPick={(model) => save({ ...job, model })}
        />
      </div>
      <Field label="Effort" hint="Low is usually enough for keeping track. Other AIs than Claude ignore this.">
        <select value={job.effort} disabled={!job.enabled} onChange={(e) => save({ ...job, effort: e.target.value as Effort })}>
          {EFFORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {error && <Notice>{error}</Notice>}
      <p className="fine">Changes are saved as you make them and apply from the next reply.</p>
    </div>
  );
}

function NoteTakerJobForm() {
  const { app, setApp } = useApp();
  const [job, setJob] = useState<NoteTakerJob>(app.noteTaker);
  const [error, setError] = useState<string | null>(null);
  const usedId = job.connectionId ?? app.narrator.connectionId;
  const connection = app.connections.find((c) => c.id === usedId);
  const models = useModels(usedId);

  function save(next: NoteTakerJob): void {
    setJob(next);
    setError(null);
    api
      .setNoteTaker(next)
      .then(setApp)
      .catch((err: unknown) => setError(messageOf(err)));
  }

  if (app.connections.length === 0) {
    return (
      <div className="card muted">
        <p><ConnectFirst /> first. The note-taker uses the narrator's AI unless you choose another.</p>
      </div>
    );
  }

  const sameAsNarrator = usedId === app.narrator.connectionId;
  const fallbackModel =
    (sameAsNarrator && app.narrator.model) ||
    connection?.defaultModel ||
    (connection?.kind === "anthropic" ? "claude-opus-5-6" : connection?.kind === "standin" ? "stand-in" : "");

  return (
    <div className="card form">
      <p className="muted">
        After each reply the note-taker reads what was just written and notes down what must not be forgotten: names,
        promises, where things are, who knows what. Every note has to quote the words it came from, and Cerberus throws
        out any note whose quote isn't really in the message. When a scene ends it also writes the account that stands
        in for that scene later. It works in the background and never holds up the story.
      </p>
      <label className="check">
        <input type="checkbox" checked={job.enabled} onChange={(e) => save({ ...job, enabled: e.target.checked })} />
        <span>
          Take notes
          <span className="field-hint" style={{ display: "block" }}>
            Switched off, nothing is written down and every scene is sent to the narrator in full, which costs more as a
            story grows.
          </span>
        </span>
      </label>
      <div className="form-two">
        <Field label="Which AI takes the notes">
          <select
            value={job.connectionId ?? ""}
            disabled={!job.enabled}
            onChange={(e) => save({ ...job, connectionId: e.target.value === "" ? null : Number(e.target.value), model: "" })}
          >
            <option value="">The same as the narrator</option>
            {app.connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <ModelField
          value={job.model}
          models={models}
          usual={fallbackModel}
          hint="A smaller model such as claude-haiku-5-5 is cheaper and often enough."
          disabled={!job.enabled}
          onPick={(model) => save({ ...job, model })}
        />
      </div>
      <Field label="Effort" hint="Low is usually enough for taking notes. Other AIs than Claude ignore this.">
        <select value={job.effort} disabled={!job.enabled} onChange={(e) => save({ ...job, effort: e.target.value as Effort })}>
          {EFFORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {error && <Notice>{error}</Notice>}
      <p className="fine">Changes are saved as you make them and apply from the next reply.</p>
    </div>
  );
}

/** How far one scene moves a number. Saved when it is let go of. */
function StepSlider({ step, on, onSet }: { step: number; on: boolean; onSet: (step: number) => void }) {
  const [draft, setDraft] = useState(step);
  const done = (): void => {
    if (draft !== step) onSet(draft);
  };
  return (
    <label className="head-slider">
      <span>
        A scene moves a number by at most <strong>{draft}</strong> {draft === 1 ? "point" : "points"}
      </span>
      <input type="range" min={STEP_LIMITS.least} max={STEP_LIMITS.most} step={STEP_LIMITS.by} value={draft} disabled={!on} onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} />
    </label>
  );
}
