// Settings: one list of sections down the left, and one section's page beside
// it. A page is rows: a name, one plain line and the control, with the long
// text behind "More". The order of it all is settingsOrder.ts.

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { STEP_LIMITS } from "../../shared/between.ts";
import { FULL_SCENES } from "../../shared/choices.ts";
import type { ConnectionInfo, ConnectionTestResult, FullScenes, WorldDetail, WorldSummary } from "../../shared/types.ts";
import { api, messageOf, thePc } from "../api.ts";
import { Frame, href, useApp } from "../App.tsx";
import { takeToPart } from "../comfort.ts";
import { ConnectionForm, FailureView, kindLabel, PRESETS, type ConnectionPreset } from "../forms.tsx";
import { storyBefore } from "../guide/from.ts";
import { dollars, seconds } from "../lib.ts";
import { useNarrow } from "../narrow.ts";
import { Button, Field, Modal, Notice, Spinner } from "../ui.tsx";
import { AiSwitchesSection } from "./AiSwitches.tsx";
import { BackupsSection, KeyLockNote } from "./Backups.tsx";
import { ComfortSection } from "./Comfort.tsx";
import { ContextFields } from "./ContextFields.tsx";
import { CoreSection } from "./Core.tsx";
import { ExtensionsSection } from "./Extensions.tsx";
import { LengthField } from "./LengthField.tsx";
import { LookSection } from "./Look.tsx";
import { MeaningRow } from "./Meaning.tsx";
import { PicturesSection } from "./Pictures.tsx";
import { presetSummary, PresetsSection } from "./Presets.tsx";
import { PromptLogSection } from "./PromptLog.tsx";
import { PromptsSection } from "./Prompts.tsx";
import { RemoteSection } from "./Remote.tsx";
import { ServicesSection } from "./Services.tsx";
import { HeadsRows } from "./SettingsHeads.tsx";
import { JobsTable } from "./SettingsJobs.tsx";
import { SettingsList } from "./SettingsList.tsx";
import { FIRST_SECTION, partWord, placeIn, SETTINGS_SECTIONS } from "./settingsOrder.ts";
import { Footnote, JobsContext, OpenSection, Row, SectionPage, SettingsFail, SwitchRow, useJobs, useSaved, useSectionOpen, useTurn, type Jobs } from "./SettingsRows.tsx";
import { RulesRows } from "./SettingsRules.tsx";
import { showSetting } from "./SettingsSearch.tsx";
import type { Setting } from "./settingsSearch.ts";
import { StoryLookSection } from "./StoryLook.tsx";
import { ThinkingMarks } from "./Thinking.tsx";
import { UpdateSection } from "./Update.tsx";
import { VoicesSection } from "./Voices.tsx";

/**
 * Where in Settings the address leads ("#/settings/memory", or one row of a
 * section: "#/settings/voices"), or null when it is Settings itself. It
 * follows the address, except on the way out: the page stays as it is while
 * the red crosses it.
 */
function usePlaceInAddress(base: string): { section: string; part: string | null } | null {
  const [place, setPlace] = useState(() => placeIn(window.location.hash));
  useEffect(() => {
    const onHash = (): void => {
      const { hash } = window.location;
      if (hash === base || hash.startsWith(`${base}/`)) setPlace(placeIn(hash));
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [base]);
  return place;
}

export function Settings() {
  const { app } = useApp();
  const [error, setError] = useState<string | null>(null);
  const fail = useCallback((err: unknown) => setError(messageOf(err)), []);
  const base = href.settings();
  const named = usePlaceInAddress(base);
  // With no section named, a wide screen shows the first beside the list, and a narrow one shows the list alone.
  const narrow = useNarrow();
  const section = named?.section ?? FIRST_SECTION;
  const part = named?.part ?? null;
  const at = SETTINGS_SECTIONS.find((s) => s.id === section)!;
  // Asked once: the list picks a world from them, and each page says whose settings it shows.
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  useEffect(() => {
    void api.worlds().then(
      (w) => setWorlds(w.worlds),
      () => undefined,
    );
  }, []);
  const world = worlds.find((w) => w.id === app.settingsOf)?.name ?? "";
  const [copied, setCopied] = useState(0);
  const page = useRef<HTMLElement>(null);
  // What is being looked for in Settings. It stays while a section it found is open, so the next find is a press away.
  const [looking, setLooking] = useState("");
  // The setting that was pressed in what the search found, until its section is open.
  const wanted = useRef<Setting | null>(null);
  // Settings that was opened from a story has the way back to it, as every other page of a story has.
  const story = storyBefore();

  const key = named ? `${named.section}/${named.part ?? ""}` : "";
  const was = useRef<string | null>(null);
  useEffect(() => {
    const first = was.current === null;
    if (was.current === key) return;
    was.current = key;
    const setting = wanted.current;
    wanted.current = null;
    if (!first) {
      setError(null);
      // The browser's own Back can change the section under an open dialog, which would then hold the whole page shut, unseen.
      for (const dialog of page.current?.closest(".frame")?.querySelectorAll("dialog[open]") ?? []) dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
      // On a narrow screen the word that was pressed is gone with the list, so the keyboard goes on to the page.
      const on = document.activeElement;
      if (named && on instanceof HTMLElement && on !== document.body && on.offsetParent === null) page.current?.focus();
    }
    // In a window too short for the whole list, the word of the section that is open is brought into sight.
    const list = page.current?.closest(".frame")?.querySelector<HTMLElement>(".frame-index");
    const word = list?.querySelector('[aria-current="page"]');
    if (list && word) {
      const past = word.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom;
      if (past > 0) list.scrollTop += past + 40;
    }
    const row = part ? document.getElementById(`settings-${part}`) : null;
    if (setting && !setting.whole && setting.part === part) {
      showSetting(setting);
    } else if (row && at.parts[0]![0] !== part) {
      // One row of a section was asked for: it is brought into sight, with a line round it for a moment.
      row.scrollIntoView({ block: "start" });
      if (row.matches(".set-row")) {
        row.setAttribute("data-found-setting", "");
        window.setTimeout(() => row.removeAttribute("data-found-setting"), 2500);
      }
    } else if (!first) {
      window.scrollTo(0, 0);
    }
    // For whoever finds their way without a mouse (Comfort): the keyboard goes to the heading of what was opened.
    if (!first && named) takeToPart(row ?? page.current!);
    // Only the place in the address decides this: what it reads is as the page stands once that has changed.
  }, [key]);

  return (
    <OpenSection.Provider value={section}>
      <SettingsFail.Provider value={fail}>
        <Frame
          name="Settings"
          indexWord="All settings"
          indexAt={base}
          atIndex={!named}
          back={story ? href.story(story.worldId, story.storyId) : undefined}
          split
          index={
            <SettingsList
              shown={named || !narrow ? section : null}
              worlds={worlds}
              looking={looking}
              onLook={setLooking}
              page={page}
              onPick={(setting) => {
                if (setting.part === part) showSetting(setting);
                else wanted.current = setting;
              }}
              onCopied={() => setCopied((n) => n + 1)}
            />
          }
        >
          <main className="page settings-page" ref={page} tabIndex={-1} key={copied} data-section={section}>
            <div className="page-head">
              <p className="page-of">{at.of === "all" ? "Settings · Every world" : world ? `Settings · ${world}` : "Settings"}</p>
              <h1>{at.name}</h1>
            </div>
            <p className="set-about">{at.about}</p>
            {error && (
              <div className="settings-failed">
                <Notice onDismiss={() => setError(null)}>{error}</Notice>
              </div>
            )}
            <TheJobs>
              <SectionPage id="ai">
                <AiSection />
              </SectionPage>
              <SectionPage id="writing">
                <WritingSection />
              </SectionPage>
              <SectionPage id="memory">
                <MemorySection />
              </SectionPage>
              <SectionPage id="heads">
                <HeadsRows />
              </SectionPage>
              <SectionPage id="extras">
                <ExtrasSection />
              </SectionPage>
              <SectionPage id="rules">
                <RulesRows />
              </SectionPage>
              <SectionPage id="advanced">
                <AdvancedSection />
              </SectionPage>
              <SectionPage id="appearance">
                <Block part="look">
                  <LookSection />
                </Block>
                <Block part="story">
                  <StoryLookSection />
                </Block>
                <Block part="comfort">
                  <ComfortSection />
                </Block>
              </SectionPage>
              <SectionPage id="voice">
                <div className="set-part" id="settings-voices">
                  <VoicesSection />
                </div>
              </SectionPage>
              <SectionPage id="pictures">
                <div className="set-part" id="settings-pictures">
                  <PicturesSection />
                </div>
              </SectionPage>
              <SectionPage id="phone">
                <div className="set-part" id="settings-devices">
                  <RemoteSection />
                </div>
              </SectionPage>
              <SectionPage id="extensions">
                <TheExtensions />
              </SectionPage>
              <SectionPage id="backups">
                <BackupsAndUpdates />
              </SectionPage>
            </TheJobs>
          </main>
        </Frame>
      </SettingsFail.Provider>
    </OpenSection.Provider>
  );
}

/** Every job as one piece each, for the pages that change a part of one. */
function TheJobs({ children }: { children: ReactNode }) {
  const { app } = useApp();
  const jobs: Jobs = {
    narrator: useSaved(app.narrator, api.setNarrator),
    noteTaker: useSaved(app.noteTaker, api.setNoteTaker),
    tracker: useSaved(app.tracker, api.setTracker),
    evil: useSaved(app.evil, (next) => api.setHead("evil", next)),
    chaos: useSaved(app.chaos, (next) => api.setHead("chaos", next)),
    pretend: useSaved(app.pretend, api.setPretend),
    sibyl: useSaved(app.sibyl, api.setSibyl),
  };
  return <JobsContext.Provider value={jobs}>{children}</JobsContext.Provider>;
}

/** A part that is more than a row: a list, a form or a table, under its name. */
function Block({ part, every, children }: { part: string; every?: boolean; children: ReactNode }) {
  return (
    <section className="section" id={`settings-${part}`}>
      <h3>
        {partWord(part)}
        {every && <span className="badge"> Every world</span>}
      </h3>
      {children}
    </section>
  );
}

// ---- AI ------------------------------------------------------------------------------

function AiSection() {
  const { app, setApp } = useApp();
  const [adding, setAdding] = useState<ConnectionPreset | "choose" | null>(null);
  const [editing, setEditing] = useState<ConnectionInfo | null>(null);
  const [removing, setRemoving] = useState<ConnectionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <section className="section" id="settings-connections">
        <div className="section-head">
          <h3>
            Connections <span className="badge">Every world</span>
          </h3>
          <Button onClick={() => setAdding("choose")}>Add a connection</Button>
        </div>
        <p className="muted">The AI services Cerberus can reach. Every world shares them.</p>
        {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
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
              <ConnectionCard key={c.id} connection={c} narrates={app.narrator.connectionId === c.id} onEdit={() => setEditing(c)} onRemove={() => setRemoving(c)} />
            ))}
          </div>
        )}
        <KeyLockNote again={app.connections} />
      </section>

      <section className="section" id="settings-jobs">
        <h3>Who does what</h3>
        <p className="muted">Each job can have an AI of its own. Left alone, a job uses the narrator's.</p>
        <JobsTable key={app.connections.length} />
      </section>

      <Row
        part="spent"
        every
        line="Estimated, across every story."
        control={<b data-spent>{dollars(app.totalCostUsd)}</b>}
        more={<p>Worked out from Anthropic's public prices for each reply's tokens. A subscription or a proxy is billed differently, and replies from AIs whose prices Cerberus doesn't know are not counted.</p>}
      />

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
    </>
  );
}

function ConnectionCard({ connection: c, narrates, onEdit, onRemove }: { connection: ConnectionInfo; narrates: boolean; onEdit: () => void; onRemove: () => void }) {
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

// ---- Writing -------------------------------------------------------------------------

function WritingSection() {
  const { app } = useApp();
  const { narrator } = useJobs();
  const turn = useTurn();
  const settings = href.settings();
  const t = app.thinking;

  return (
    <>
      <Row part="length" line="How long the narrator's replies are, in words.">
        <LengthField range={narrator.now} onPick={(range) => narrator.save(range)} />
      </Row>

      <WorldPreset />

      <PresetsSection />

      <SwitchRow
        part="gestures"
        line="Stops every character sighing and smirking alike. It costs one more request for each person."
        more={
          <>
            <p>
              An AI that rereads its own stock gesture ten times writes it an eleventh, and telling it not to only brings the gesture's cousin. This works on what the narrator is given to work from, and
              changes no word of the story as you read it.
            </p>
            <p>
              After the first reply someone is in, the AI that does Memory writes a few things only that person would do when they are uneasy, angry, pleased, thinking, holding something back or warm toward
              someone. Before each reply the narrator is handed one for each, the one that has waited longest. You can read and change them on the person's page. One more request for each person, once.
            </p>
          </>
        }
        checked={app.fresh.stock}
        onSet={(stock) => turn(api.setFresh({ stock }))}
        data-fresh="stock"
      />

      <SwitchRow
        part="worn"
        line="Stops a worn phrase feeding itself. A reply costs a little more each time a phrase wears out."
        more={
          <p>
            When the narrator has written the same run of words in three replies of a story, that phrase is cut from the copy of the story it is sent, so it stops learning the habit from itself. Only
            narration, never what someone says. No AI is asked anything, and no word of the story changes as you read it. Each time a new phrase wears out, one reply costs a little more, because the story so
            far has to be read afresh.
          </p>
        }
        checked={app.fresh.trim}
        onSet={(trim) => turn(api.setFresh({ trim }))}
        data-fresh="trim"
      />

      <SwitchRow
        part="thinking"
        line={'Adds "Thinking" to the words beside each new reply. It can spoil the story.'}
        more={
          <p>
            The narrator knows things your character has not found out, and its thinking may say them. Claude gives a summary of its thinking, not all of it. How hard the narrator thinks is its Effort, in the
            table under <a href={`${settings}/jobs`}>AI</a>.
          </p>
        }
        checked={t.show}
        onSet={(show) => turn(api.setThinking({ show }))}
        data-thinking="show"
      />
      <SwitchRow under name="Open the thinking on the newest reply" line="Without a press." checked={t.open} disabled={!t.show} onSet={(open) => turn(api.setThinking({ open }))} data-thinking="open" />

      <SwitchRow
        part="echo"
        line="“The harbor?” at the start of an answer is taken out before you see it."
        more={
          <p>
            You say you want to go to the harbor, and the answer begins “The harbor?”. That opening is taken out before you see it, and the story keeps the reply without it. Every cut is listed in{" "}
            <a href={`${settings}/log`}>the prompt log</a>, under Advanced.
          </p>
        }
        checked={narrator.now.cutEchoes}
        onSet={(cutEchoes) => narrator.save({ cutEchoes })}
      />
    </>
  );
}

/** Which preset this world is written with. It is kept with the world, so it is read from the world and saved to it. */
function WorldPreset() {
  const { app } = useApp();
  const worldId = app.settingsOf;
  const open = useSectionOpen("writing");
  const id = useId();
  const [world, setWorld] = useState<WorldDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Read each time the page comes into sight: the world's own page, or Sibyl, may have changed it since.
  useEffect(() => {
    if (!open || !worldId) return;
    let current = true;
    api.world(worldId).then(
      (w) => current && setWorld(w),
      (err: unknown) => current && setError(messageOf(err)),
    );
    return () => {
      current = false;
    };
  }, [open, worldId]);

  const line = "The way of writing every story of this world is told in.";
  if (!worldId) {
    return <Row part="preset" line="There is no world yet. Each world picks a preset of its own, here, once there is one." />;
  }

  // A preset that has been removed since reads as none.
  const picked = app.presets.find((p) => p.id === world?.presetId);
  const pick = (presetId: string): void => {
    setBusy(true);
    setError(null);
    // The world is read again first: its name and what is written about it may have changed on its own page since.
    api
      .world(worldId)
      .then((w) => api.updateWorld(worldId, { name: w.name, premise: w.premise, style: w.style, presetId }))
      .then(setWorld)
      .catch((err: unknown) => setError(messageOf(err)))
      .finally(() => setBusy(false));
  };

  return (
    <Row
      part="preset"
      labelFor={id}
      line={line}
      more={
        <p>
          A preset is a set of switches for how the story is written: who tells it, in which tense, how much is said and shown, and your own notes. Presets are made and changed below, under Manage presets. What
          the world's own page says under “How it should be written” is added to its preset, and wins where the two differ.
        </p>
      }
      control={
        <select id={id} value={picked?.id ?? ""} disabled={!world || busy} onChange={(e) => pick(e.target.value)} data-world-preset>
          <option value="">None</option>
          {app.presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      }
    >
      {(picked || error) && (
        <>
          {picked && <p className="fine">{picked.about || presetSummary(picked)}</p>}
          {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
        </>
      )}
    </Row>
  );
}

// ---- Memory --------------------------------------------------------------------------

function MemorySection() {
  const { app } = useApp();
  const { noteTaker, tracker } = useJobs();
  const turn = useTurn();
  const settings = href.settings();
  const notes = noteTaker.now.enabled;

  return (
    <>
      <SwitchRow
        part="notes"
        line="Notes what must not be forgotten after each reply. Off, nothing is noted and every scene is sent whole, which costs more as a story grows."
        more={
          <p>
            After each reply the note-taker reads what was just written and notes down what must not be forgotten: names, promises, where things are, who knows what. Every note has to quote the words it
            came from, and Cerberus throws out any note whose quote isn't really in the message. When a scene ends it also writes the account that stands in for that scene later. It works in the background
            and never holds up the story.
          </p>
        }
        checked={notes}
        onSet={(enabled) => noteTaker.save({ enabled })}
      />

      <SwitchRow
        part="tracker"
        line="Keeps the time, the place, the weather and who is here. It reads each reply, which is one more request."
        more={
          <>
            <p>
              After each reply the scene tracker reads what was just written and brings the scene up to date: how much time went by, where the story is, the weather, who came and went, and what each person
              there is doing, how they look and how they seem. It reports only what changed, each change has to quote the words that show it, and Cerberus throws out a change whose quote isn't really in the
              reply. The clock only ever moves forward. It works in the background and never holds up the story.
            </p>
            <p>
              Switched off, the time, the place and the weather move only when you change them, and people leave only when you say so. The scene tracker reads along with the notes, so it also rests while
              Remember the story is off.
            </p>
          </>
        }
        checked={tracker.now.enabled}
        onSet={(enabled) => tracker.save({ enabled })}
        data-settings="tracker"
      />
      <SwitchRow
        under
        name="Show how it came to be so"
        line="Adds every change the scene tracker wrote down to the Scene tracker page, newest first."
        more={
          <p>
            For each person and place of the story: every change, with the words that showed it and a way to that line. It asks no AI anything, and holds only what the story you are playing has shown.
          </p>
        }
        checked={tracker.now.history === true}
        onSet={(history) => tracker.save({ history })}
      />

      <SwitchRow
        part="links"
        line="Keeps who is what to whom, and who belongs where. One small request after each reply."
        more={
          <p>
            A world keeps a web of who is what to whom, who belongs to which group and place, and who died by whose hand. It is worked out once from what is written about the world, and after each reply the
            AI that does Memory is asked what the reply changed in it. The narrator is told how the people in a scene are tied. The Atlas shows it under Relationships and Revenge. Inventory is read in the
            same request, so the two together cost no more than one of them.
          </p>
        }
        checked={app.links}
        onSet={(on) => turn(api.setLinks(on))}
        data-links
      />

      <SwitchRow
        part="inventory"
        line="Keeps who has what on them. It works with Relationships off."
        more={
          <p>
            What people carry, are given, lose and hand over is kept from what the stories show, and the narrator is told what the people in a scene have on them. The Atlas shows it under Inventory. It is read
            in the same small request as Relationships, so the two together cost no more than one of them, and either works with the other off.
          </p>
        }
        checked={app.inventory}
        onSet={(on) => turn(api.setInventory(on))}
        data-inventory
      />

      <SwitchRow
        part="between"
        line="Familiarity, trust and liking move as scenes go well or badly. One small request for each scene."
        more={
          <p>
            Everyone the narrator plays has three numbers for each person they know: familiarity, trust and liking. When a scene ends, the AI that does Memory says how it went for each of them, without being
            told why it is asked, and the app moves the numbers. The narrator is told only how each person acts because of it. You see the numbers on a character's page, under Relationships.
          </p>
        }
        checked={app.between.on}
        onSet={(on) => turn(api.setBetween({ on }))}
        data-settings="between"
      />
      <Row under name="How fast feelings change" line="A tag can change this for one person. At 1 point, a stranger is familiar after three scenes and close after seven.">
        <StepSlider step={app.between.step} on={app.between.on} onSet={(step) => turn(api.setBetween({ step }))} />
      </Row>

      <SwitchRow
        part="newcomers"
        line="A ferryman who speaks in two replies gets a page of their own. One request for each one kept."
        more={
          <p>
            A narrator brings in a ferryman or a neighbour, and by the next scene the world has forgotten them. With this on, someone who is not on a world's list of characters and has spoken in two replies
            of a story is kept: they get a page of their own and are a person of that world from then on, in this story and any other. Who they are, how they look and how they talk are written from what
            the story showed. What they want is dealt by the app, and always hangs on someone already in the world, so a newcomer is tied in from the start. You can change or delete them like anyone else.
          </p>
        }
        checked={app.newcomers}
        onSet={(on) => turn(api.setNewcomers(on))}
        data-newcomers
      />

      <SwitchRow
        part="newplaces"
        line="A tavern a story makes up joins the world's Places. No extra request."
        more={
          <p>
            A place joins the world's Places when a scene happens there, or once the story has named it twice. It is written down with what the story showed of it and what it lies inside, so that people can
            live and work there. Undo the reply and the place goes too, unless you have changed it. One you delete stays deleted. It is read along with Relationships and Inventory, and rests while both of
            those are off.
          </p>
        }
        checked={app.newPlaces}
        onSet={(on) => turn(api.setNewPlaces(on))}
        data-newplaces
      />

      <MeaningRow />

      <Footnote>
        Which AI does the remembering is chosen under <a href={`${settings}/jobs`}>AI</a>.
      </Footnote>
    </>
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

// ---- Extras --------------------------------------------------------------------------

function ExtrasSection() {
  const { app } = useApp();
  const { pretend } = useJobs();
  const turn = useTurn();
  const settings = href.settings();

  return (
    <>
      <SwitchRow
        part="ideas"
        line="For when you are stuck: three things your character could do next. One request each time you ask."
        more={
          <p>
            With this on, the line you write on gains the word Ideas. Press it and the AI writes three things your character could do now, each a different kind of move, from what has happened in the story
            so far. They open on a page of their own. Press one to put it in your message, change it if you like, and send it yourself: nothing is ever sent for you. The AI that writes them, Suggestions in the
            table under <a href={`${settings}/jobs`}>AI</a>, is shown only what you have been shown, so an idea cannot give away what is hidden.
          </p>
        }
        checked={app.ideas}
        onSet={(on) => turn(api.setIdeas(on))}
        data-ideas
      />

      <SwitchRow
        part="word"
        line="People in a scene have heard what your character did, or have not. No AI is asked anything more."
        more={
          <p>
            What your character does gets about. With this on, the narrator is told what the people in a scene could have heard of it by now, and who has heard nothing at all. It goes by what your stories have
            shown: how long ago it was, how far off, who was there, and who knows whom. The barman across the river has heard who broke the window. A stranger off the train does not even know your name. The
            Atlas gains a chapter, Reputation, that shows who has heard what, where you can also hush a thing up or let it get about. It adds a few lines to what the narrator is sent with a reply.
          </p>
        }
        checked={app.word}
        onSet={(on) => turn(api.setWord(on))}
        data-word
      />

      <SwitchRow
        part="days"
        line="Everyone can have a day of their own, so the smith is not at the forge at three in the morning."
        more={
          <p>
            Left to itself, a story leaves its people standing where you last saw them, and whoever you ask for is always in. With this on, everyone in a world can have a day of their own, a few lines of where
            they are and what they are at, hour by hour. The narrator is told who would be where at the story's hour, who has somewhere else to be, and that a place is empty at night. It is habit, not fact:
            what the story shows always wins. The Atlas gains two chapters, Schedules and At this hour. No AI is asked anything for this, and it adds a few lines to what the narrator is sent with a reply. You
            can write the days by hand. If you would rather have them written for you, a button on Schedules does it with one request to the AI that does Memory each time you press it.
          </p>
        }
        checked={app.days}
        onSet={(on) => turn(api.setDays(on))}
        data-days
      />

      <SwitchRow
        part="mystery"
        line="Something to find out, with its answer settled before anybody goes looking. The newest part, and the least sure to work."
        more={
          <p>
            With this on, the Atlas gains a chapter, Mystery, where you ask for one. The AI that writes the story thinks it up out of your world, a second request checks that it holds together, and you are
            told only the question. The clues are written from the answer. Everything else in the story is scenery, and the narrator is told to leave it at that. What Evil and Chaos make up is kept true as
            well.
          </p>
        }
        checked={app.truth}
        onSet={(on) => turn(api.setTruth(on))}
      />

      <SwitchRow
        part="tellings"
        line="Undo a few turns and play on differently, and the turns you left are kept to go back to."
        more={
          <p>
            For trying a different turn from an earlier point without losing the story you have. With this on, take a few turns back with Undo and play on differently, and the turns you left are kept: the
            words Other tellings appear under the line you write on. Press them to see what each holds, and go to one. The telling you were in is kept in its place, so you can go back and forth. Only the
            telling you are in is the story: the notes, the scene tracker and the rest of the world follow it, and nothing is ever told twice. Tellings are kept until the scene ends, five at most for a story.
            Going to one asks the narrator for nothing: the turns come back as they were written.
          </p>
        }
        checked={app.keepTellings}
        onSet={(on) => turn(api.setKeepTellings(on))}
        data-keep-tellings
      />

      <SwitchRow
        part="leftoff"
        line="A story opened six hours or more after its last line says where you left off. No AI is asked anything."
        more={
          <p>
            For coming back to a story after days away. With this on, such a story shows a few quiet lines over the line you write on: how long ago you were here, what the scene before this one came to,
            your own last line, and what is still open. Every one of them is something Cerberus already keeps and shows on a page of its own, so nothing is said that you have not been shown. Hide puts them
            away until the story has moved on and been left again.
          </p>
        }
        checked={app.leftOff}
        onSet={(on) => turn(api.setLeftOff(on))}
        data-left-off-switch
      />

      <SwitchRow
        part="seeds"
        line="Suggests people, places and plots for a world. Only what you tick is added. One request each time you ask."
        more={
          <p>
            A story in an empty world tends to go the same way every time, because the narrator, Evil and Chaos have nothing of the world's own to work from. With this on, the Atlas gains the chapter World
            builder. There you say a line or two about the world and press Suggest, and the AI that does Memory writes a few people who want things, places, Knives, chance cards and, if you give the world's
            first day, a plot or two. You read them, change what you like, and tick the ones to keep. Nothing is added to a world that you did not tick.
          </p>
        }
        checked={app.seeds}
        onSet={(on) => turn(api.setSeeds(on))}
        data-seeds
      />

      <SwitchRow
        part="pretend"
        line="The app plays a second story in this world by itself, to test that one story reaches another."
        more={
          <p>
            The pretend player writes that story's player lines. It is told a person, a goal and some habits, and nothing about what is being tested. You start one from a world's page. Its AI is the one called
            Suggestions in the table under <a href={`${settings}/jobs`}>AI</a>.
          </p>
        }
        checked={pretend.now.enabled}
        onSet={(enabled) => pretend.save({ enabled })}
        data-pretend-job
      >
        {pretend.now.enabled && app.pretendIsNarrator && (
          <Notice kind="info">
            The pretend player is the same AI and model as the narrator. It works, but an AI playing against itself goes easy on itself. A different model for Suggestions, under AI, makes a harder test.
          </Notice>
        )}
      </SwitchRow>
    </>
  );
}

// ---- Advanced ------------------------------------------------------------------------

function AdvancedSection() {
  const { refreshApp } = useApp();
  const { narrator } = useJobs();
  const open = useSectionOpen("advanced");

  return (
    <>
      <AiSwitchesSection />

      <PromptsSection />

      <Block part="context">
        <p className="muted">How much of a story goes to the narrator with each reply.</p>
        <div className="form">
          <Field
            label="Scenes sent word for word"
            hint="Scenes further back are sent as the short account written when each one ended, with the facts that matter recalled from memory. A scene that has no account yet is always sent in full."
          >
            <select value={narrator.now.fullScenes} onChange={(e) => narrator.save({ fullScenes: e.target.value as FullScenes })}>
              {FULL_SCENES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <ContextFields limits={narrator.now} onPick={(change) => narrator.save(change)} />
          <p className="fine">Changes are saved as you make them and apply from the next reply.</p>
        </div>
      </Block>

      <Block part="marks">
        <ThinkingMarks />
      </Block>

      <PromptLogSection open={open} every />

      <CoreSection open={open} onChanged={() => void refreshApp()} />
    </>
  );
}

// ---- Extensions, Backups and updates ---------------------------------------------------

function TheExtensions() {
  const { refreshApp } = useApp();
  return <ExtensionsSection open={useSectionOpen("extensions")} onChanged={() => void refreshApp()} />;
}

function BackupsAndUpdates() {
  const { app } = useApp();
  return (
    <>
      <Block part="backups">
        <BackupsSection />
      </Block>
      <Block part="update">
        {/* True on a phone or any other device than the PC Cerberus runs on. */}
        <UpdateSection away={app.door === "outside"} />
      </Block>
      <Block part="report">
        <p className="muted">
          Makes a text file that says which Cerberus this is, which pieces are on and how everything is set. Add what went wrong at the top, and send the file along. It never holds a key, a story, a world,
          a person, or anything else you wrote, so it can be posted where others read it.
        </p>
        <div className="row">
          <a className="btn" href={api.bugReportUrl()} download>
            Make a bug report
          </a>
        </div>
      </Block>
      <Block part="services">
        <ServicesSection />
      </Block>
    </>
  );
}
