// Who is here: where and when the scene is, and who is in it.

import { useState, type FormEvent } from "react";
import { isOnlyEnemy, withoutEnemies } from "../../shared/enemies.ts";
import { formatStoryTime } from "../../shared/time.ts";
import type { CastMember, Person, PlayState, SceneInput } from "../../shared/types.ts";
import { PersonForm } from "../people/PersonForm.tsx";
import { useRulebook } from "../rulebook/Check.tsx";
import { cx } from "../lib.ts";
import { PeoplePicker, SceneFields } from "../screens/World.tsx";
import { WouldBeHere } from "../days/Would.tsx";
import { Button, Modal } from "../ui.tsx";
import type { Arc, Condition, Cover } from "../../shared/rules.ts";
import { ConditionChips, type ConditionActions } from "./Conditions.tsx";
import { PhaseChip, type PhaseActions } from "./Phases.tsx";
import { CoverChip, type CoverActions } from "./Covers.tsx";
import type { PersonNow, SceneNow } from "../../shared/tracker.ts";
import { href } from "../App.tsx";
import { ClockShift, OwnFieldsForm, TrackBehindNote, TrackFacts, TrackLines, TrackReadList, type TrackActions } from "./Tracker.tsx";

export interface SceneActions {
  updateScene: (scene: SceneInput) => Promise<boolean>;
  setCast: (member: CastMember) => Promise<boolean>;
  endScene: (scene: SceneInput, castIds: number[]) => Promise<boolean>;
  /** Fetch the story again, for when the world changed but the scene could not. */
  reload: () => Promise<void>;
  conditions: ConditionActions;
  phases: PhaseActions;
  covers: CoverActions;
  /** What the scene tracker keeps, changed or fixed by hand. */
  track: TrackActions;
}

export function ScenePanel({ state, busy, actions, said }: { state: PlayState; busy: boolean; actions: SceneActions; /** What the page said when something was refused, for a dialog that covers it. */ said?: string | null }) {
  const [editingScene, setEditingScene] = useState(false);
  const [bringing, setBringing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState(false);
  const [fieldsOpen, setFieldsOpen] = useState(false);

  const { scene, cast, people, now } = state;
  const byId = new Map(people.map((p) => [p.id, p]));
  const here = cast.filter((c) => c.present);
  const gone = cast.filter((c) => !c.present);
  const hereIds = new Set(here.map((c) => c.personId));
  // An enemy who was in this scene is under "Left the scene", with a way back. The others are not offered.
  const absent = withoutEnemies(people).filter((p) => !hereIds.has(p.id));
  const facts = [scene.storyTime ? formatStoryTime(scene.storyTime) : "", scene.weather].filter(Boolean);

  const setClock = (storyTime: string): Promise<boolean> => actions.updateScene({ place: scene.place, weather: scene.weather, storyTime });

  async function bringIn(person: Person): Promise<void> {
    const before = cast.find((c) => c.personId === person.id);
    if (await actions.setCast({ personId: person.id, present: true, state: before?.state ?? "" })) setBringing(false);
  }

  return (
    <>
      <section className="side-section" aria-labelledby="scene-head">
        <div className="side-head">
          <h3 id="scene-head">Scene {scene.seq}</h3>
          {!editingScene && (
            <Button small aria-label="Change the place, time or weather" title="Change the place, time or weather" onClick={() => setEditingScene(true)}>
              Change
            </Button>
          )}
        </div>
        {editingScene ? (
          <SceneEditor
            places={state.places}
            initial={scene}
            onCancel={() => setEditingScene(false)}
            onSave={async (next) => {
              if (await actions.updateScene(next)) setEditingScene(false);
            }}
          />
        ) : now ? (
          <>
            <TrackFacts now={now} busy={busy} actions={actions.track} onClock={setClock} />
            <p className="fine">
              The scene tracker keeps these from what the story shows, after every reply. Fix one and it leaves it alone.{" "}
              <a href={href.now(state.world.id, state.story.id)}>Scene tracker</a> has everyone else.
            </p>
          </>
        ) : (
          <>
            <div className="scene-place">{scene.place || "Somewhere unnamed"}</div>
            {facts.length > 0 && (
              <div className="scene-facts">
                {facts.map((f) => (
                  <span key={f}>{f}</span>
                ))}
              </div>
            )}
            <ClockShift at={scene.storyTime} busy={busy} onMove={setClock} />
          </>
        )}
      </section>

      <section className="side-section" aria-labelledby="cast-head">
        <div className="side-head">
          <h3 id="cast-head">In the scene</h3>
        </div>
        <ul className="cast-list">
          {here.map((c) => {
            const person = byId.get(c.personId);
            if (!person) return null;
            const isPlayer = person.id === state.story.playerId;
            return (
              <CastRow
                key={c.personId}
                person={person}
                page={href.person(state.world.id, person.id)}
                member={c}
                isPlayer={isPlayer}
                busy={busy}
                conditions={state.conditions.filter((x) => x.personId === person.id)}
                conditionActions={said ? { ...actions.conditions, said } : actions.conditions}
                arc={state.arcs.find((a) => a.personId === person.id)}
                phaseActions={actions.phases}
                covers={state.covers.filter((x) => x.personId === person.id)}
                coverActions={actions.covers}
                tracked={now ? { person: now.people.find((p) => p.personId === c.personId), now, actions: actions.track } : null}
                onState={(text) => void actions.setCast({ ...c, state: text })}
                onLeave={() => void actions.setCast({ ...c, present: false })}
              />
            );
          })}
        </ul>

        {gone.length > 0 && (
          <ul className="cast-list" aria-label="Left the scene">
            {gone.map((c) => {
              const person = byId.get(c.personId);
              if (!person) return null;
              return (
                <li key={c.personId} className="cast-item cast-away">
                  <div className="cast-main">
                    <div className="cast-name">
                      <span>{person.name}</span>
                    </div>
                    <span className="cast-state">Left the scene</span>
                  </div>
                  <Button small aria-label={`Bring back ${person.name}`} disabled={busy} onClick={() => void bringIn(person)}>
                    Bring back
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="side-actions">
          <Button aria-expanded={bringing} onClick={() => setBringing(!bringing)} disabled={busy}>
            Bring someone in
          </Button>
          {bringing && (
            <div className="menu">
              {absent.map((p) => (
                <button key={p.id} type="button" className="menu-item" onClick={() => void bringIn(p)}>
                  <span>
                    {p.name}
                    {p.summary && <small>{p.summary}</small>}
                  </span>
                </button>
              ))}
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  setBringing(false);
                  setAdding(true);
                }}
              >
                <span>
                  Someone new
                  <small>Add a character to this world</small>
                </span>
              </button>
            </div>
          )}
          <Button onClick={() => setEnding(true)} disabled={busy}>
            End the scene
          </Button>
          {now && (
            <Button look="quiet" onClick={() => setFieldsOpen(true)} disabled={busy} title="Have the scene tracker keep more: the moon, a wound, what is left in the purse.">
              Fields of your own
            </Button>
          )}
        </div>
      </section>

      {now && <TrackBehindNote behind={now.behind} busy={busy} actions={actions.track} />}
      {now && <TrackReadList read={now.read} notes={state.notes} writing={busy} behind={now.behind} />}
      {fieldsOpen && <OwnFieldsForm worldId={state.world.id} onClose={() => setFieldsOpen(false)} onSaved={() => void actions.reload()} />}

      {adding && (
        <PersonForm
          worldId={state.world.id}
          onClose={() => setAdding(false)}
          onSaved={(person) => {
            setAdding(false);
            // They were added from the play screen, so they are wanted in the scene now.
            void actions.setCast({ personId: person.id, present: true, state: "" }).then((ok) => {
              if (!ok) void actions.reload();
            });
          }}
        />
      )}
      {ending && <EndScene state={state} onClose={() => setEnding(false)} onEnd={actions.endScene} />}
    </>
  );
}

function CastRow({
  person,
  page,
  member,
  isPlayer,
  busy,
  conditions,
  conditionActions,
  arc,
  phaseActions,
  covers,
  coverActions,
  tracked,
  onState,
  onLeave,
}: {
  person: Person;
  /** The address of their own page. */
  page: string;
  member: CastMember;
  isPlayer: boolean;
  busy: boolean;
  conditions: Condition[];
  conditionActions: ConditionActions;
  arc: Arc | undefined;
  phaseActions: PhaseActions;
  covers: Cover[];
  coverActions: CoverActions;
  /** What the scene tracker keeps about them. Null when the scene tracker is switched off: then one line is typed by hand. */
  tracked: { person: PersonNow | undefined; now: SceneNow; actions: TrackActions } | null;
  onState: (text: string) => void;
  onLeave: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(member.state);
  // In a world played the Full way: hurt, down or dead, as the narrator is told it. Unhurt goes without saying.
  const stands = useRulebook()?.standing?.find((s) => s.personId === person.id);
  const hurt = stands && (stands.standing.state !== "up" || stands.standing.hp < stands.max) ? stands.words : "";

  function finish(save: boolean): void {
    setEditing(false);
    if (save && text.trim() !== member.state) onState(text.trim());
    else setText(member.state);
  }

  return (
    <li className="cast-item">
      <div className="cast-main">
        <div className="cast-name">
          {/* Their name leads to their own page, which lies over the story. */}
          <a className="cast-page" href={page} data-their-page={person.name}>
            {person.name}
          </a>
          {isPlayer && <span className="badge badge-accent">you</span>}
          {hurt && (
            <span className="badge" data-stands={stands?.standing.state}>
              {hurt}
            </span>
          )}
        </div>
        {tracked ? (
          tracked.person && <TrackLines person={tracked.person} fields={tracked.now.fields} busy={busy} actions={tracked.actions} />
        ) : editing ? (
          <input
            type="text"
            className="cast-state-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => finish(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter") finish(true);
              if (e.key === "Escape") finish(false);
            }}
            aria-label={`How ${person.name} is right now`}
            placeholder="Cheerful, cooking"
            maxLength={200}
            autoFocus
          />
        ) : (
          <button
            type="button"
            className={cx("cast-state", !member.state && "unset")}
            onClick={() => {
              setText(member.state);
              setEditing(true);
            }}
            disabled={busy}
            title="How they are right now. Click to change."
          >
            {member.state || (isPlayer ? "How are you right now?" : "How are they right now?")}
          </button>
        )}
        <div className="chip-row">
          {!isPlayer && <PhaseChip person={person} arc={arc} busy={busy} actions={phaseActions} />}
          {!isPlayer && <CoverChip person={person} covers={covers} busy={busy} actions={coverActions} />}
          <ConditionChips person={person} isPlayer={isPlayer} conditions={conditions} busy={busy} actions={conditionActions} />
        </div>
      </div>
      {!isPlayer && (
        <Button small aria-label={`${person.name} leaves the scene`} disabled={busy} onClick={onLeave}>
          Leaves
        </Button>
      )}
    </li>
  );
}

function SceneEditor({
  places,
  initial,
  onSave,
  onCancel,
}: {
  places: PlayState["places"];
  initial: SceneInput;
  onSave: (scene: SceneInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [scene, setScene] = useState({ place: initial.place, weather: initial.weather });
  const [saving, setSaving] = useState(false);

  function submit(e: FormEvent): void {
    e.preventDefault();
    setSaving(true);
    // The clock goes back as it stands: the story moves it, not this form.
    void onSave({ ...scene, storyTime: initial.storyTime }).finally(() => setSaving(false));
  }

  return (
    <form className="form" onSubmit={submit}>
      <SceneFields places={places} value={scene} onChange={setScene} />
      <p className="fine">Use this to set things right, or to move the story on yourself. What you change stands until a later reply changes it, and the narrator is told where things stand now.</p>
      <div className="row">
        <Button look="primary" type="submit" disabled={saving}>
          Save
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

export function EndScene({
  state,
  onClose,
  onEnd,
}: {
  state: PlayState;
  onClose: () => void;
  onEnd: (scene: SceneInput, castIds: number[]) => Promise<boolean>;
}) {
  const [scene, setScene] = useState({
    place: state.scene.place,
    weather: state.scene.weather,
  });
  // Enemies out of a fight are offered only while they are in the scene, so one who still stands can come along.
  const others = state.people.filter((p) => p.id !== state.story.playerId && (!isOnlyEnemy(p) || state.cast.some((c) => c.present && c.personId === p.id)));
  const [castIds, setCastIds] = useState<number[]>(
    state.cast.filter((c) => c.present && c.personId !== state.story.playerId).map((c) => c.personId),
  );
  const [busy, setBusy] = useState(false);

  function submit(e: FormEvent): void {
    e.preventDefault();
    setBusy(true);
    void onEnd({ ...scene, storyTime: state.nextSceneAt }, castIds).then((ok) => {
      if (ok) onClose();
      else setBusy(false);
    });
  }

  return (
    <Modal
      wide
      title={`End scene ${state.scene.seq} and begin the next`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="end-scene-form" disabled={busy}>
            Begin scene {state.scene.seq + 1}
          </Button>
        </>
      }
    >
      <form id="end-scene-form" className="form" onSubmit={submit}>
        <p className="muted">
          The scene so far stays in the story. Say where the next one opens and who is there. You can take this back with
          Undo.
        </p>
        <p className="muted" data-next-scene-at>
          {state.nextSceneAt === state.scene.storyTime
            ? "Time goes on from where the story stands. To let more of it pass, say so in what you write, such as “three days later”: the story follows, and the rest of the world moves with it."
            : `It opens on ${formatStoryTime(state.nextSceneAt)}, and the rest of the world moves with it.`}
        </p>
        <SceneFields places={state.places} value={scene} onChange={setScene} />
        {others.length > 0 && (
          <div className="field">
            <span className="field-label">Who is there</span>
            <PeoplePicker people={others} picked={castIds} onChange={setCastIds} />
            <WouldBeHere worldId={state.world.id} places={state.places} people={others} scene={{ place: scene.place, storyTime: state.nextSceneAt }} picked={castIds} onChange={setCastIds} />
          </div>
        )}
      </form>
    </Modal>
  );
}
