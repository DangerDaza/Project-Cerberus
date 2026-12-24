// The story itself: scenes, what you wrote, what the narrator wrote, and the
// small events in between.

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { speakersIn } from "../../shared/blocks.ts";
import { formatStoryTime } from "../../shared/time.ts";
import type { LiveInfo, PlayState, StoryMessage } from "../../shared/types.ts";
import { href } from "../App.tsx";
import { FailureView } from "../forms.tsx";
import { cx } from "../lib.ts";
import { Button, Icon, IconButton, Portrait, Spinner } from "../ui.tsx";
import { StoryText } from "./StoryText.tsx";

/** These must keep the same identity between draws, or every message is redrawn for every word that arrives. */
export interface TranscriptActions {
  regenerate: () => void;
  continueStory: () => void;
  undo: () => void;
  saveEdit: (messageId: number, text: string) => Promise<boolean>;
  chooseVersion: (messageId: number, index: number) => void;
  select: (messageId: number) => void;
  addNewFace: (name: string) => void;
}

/** Failures the player fixes in Settings, not by trying again. */
const SETTINGS_KINDS = new Set(["no_connection", "auth", "not_found", "unreachable", "bad_request"]);

export function Transcript({
  state,
  live,
  busy,
  selectedId,
  actions,
}: {
  state: PlayState;
  live: LiveInfo | null;
  busy: boolean;
  selectedId: number | null;
  actions: TranscriptActions;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const knownNames = useMemo(() => state.people.map((p) => p.name), [state.people]);
  const playerName = state.people.find((p) => p.id === state.story.playerId)?.name ?? "You";
  const sceneSeq = useMemo(() => new Map(state.scenes.map((s) => [s.id, s.seq])), [state.scenes]);
  const last = state.messages.at(-1);
  const lastNarrator = state.messages.find((m) => m.id === state.lastNarratorId);
  const canAct = !busy && editing === null;

  return (
    <div className="transcript-inner">
      {state.messages.map((m) => {
        if (m.role === "event") return <EventMessage key={m.id} message={m} seq={sceneSeq.get(m.sceneId) ?? 1} />;
        if (m.role === "player") {
          return (
            <PlayerMessage
              key={m.id}
              message={m}
              name={playerName}
              editing={editing === m.id}
              canEdit={canAct}
              setEditing={setEditing}
              actions={actions}
            />
          );
        }
        return (
          <NarratorMessage
            key={m.id}
            message={m}
            liveText={live && live.messageId === m.id ? live.text : null}
            knownNames={knownNames}
            isLast={m.id === state.lastNarratorId}
            canRewrite={m.id === state.lastNarratorId && state.canRewrite}
            selected={m.id === selectedId}
            editing={editing === m.id}
            canAct={canAct}
            setEditing={setEditing}
            actions={actions}
          />
        );
      })}

      {canAct && last && (
        <div className="reply-actions" role="group" aria-label="What to do next">
          {lastNarrator && lastNarrator.variant?.status !== "failed" && (
            <>
              {state.canRewrite && (
                <Button look="quiet" small icon="again" onClick={actions.regenerate}>
                  Another version
                </Button>
              )}
              <Button look="quiet" small icon="pencil" onClick={() => setEditing(lastNarrator.id)}>
                Edit
              </Button>
              <Button look="quiet" small icon="play" onClick={actions.continueStory}>
                Continue
              </Button>
            </>
          )}
          {state.canUndo && (
            <Button look="quiet" small icon="undo" onClick={actions.undo}>
              Undo
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// ---- events ---------------------------------------------------------------------------

const EventMessage = memo(function EventMessage({ message: m, seq }: { message: StoryMessage; seq: number }) {
  if (m.kind === "scene") {
    const s = m.sceneStart;
    const bits = [s?.place, s?.storyTime ? formatStoryTime(s.storyTime, { short: true }) : "", s?.weather].filter(Boolean);
    return (
      <div className="scene-mark" role="separator" aria-label={`Scene ${seq}`}>
        <span>
          <b>Scene {seq}</b>
          {bits.length > 0 && ` · ${bits.join(" · ")}`}
        </span>
      </div>
    );
  }
  if (m.kind === "dice" && m.dice) {
    const d = m.dice;
    return (
      <div className="event-line">
        <Icon name="dice" />
        <span>
          {d.label && `${d.label}: `}d{d.sides} rolled <b>{d.rolled}</b>
          {d.bonus !== 0 && (
            <>
              {d.bonus > 0 ? ` plus ${d.bonus}` : ` minus ${Math.abs(d.bonus)}`}, total <b>{d.total}</b>
            </>
          )}
        </span>
      </div>
    );
  }
  return (
    <div className="event-line">
      <Icon name="door" />
      <span>{m.text}</span>
    </div>
  );
});

// ---- what you wrote ---------------------------------------------------------------------

const PlayerMessage = memo(function PlayerMessage({
  message: m,
  name,
  editing,
  canEdit,
  setEditing,
  actions,
}: {
  message: StoryMessage;
  name: string;
  editing: boolean;
  canEdit: boolean;
  setEditing: (id: number | null) => void;
  actions: TranscriptActions;
}) {
  const onEdit = (): void => setEditing(m.id);
  const onCancel = (): void => setEditing(null);
  const onSave = async (text: string): Promise<void> => {
    if (await actions.saveEdit(m.id, text)) setEditing(null);
  };
  return (
    <article className="msg msg-player" aria-label={`${name} (you)`}>
      <Portrait name={name} size={30} />
      <div>
        <div className="msg-player-name">{name}</div>
        {editing ? (
          <EditBox initial={m.text} onCancel={onCancel} onSave={onSave} />
        ) : (
          <div className="msg-player-text">{m.text}</div>
        )}
        {m.note && <PrivateNote text={m.note} />}
      </div>
      {canEdit && !editing && (
        <div className="msg-tools">
          <IconButton icon="pencil" label="Edit what you wrote" onClick={onEdit} />
        </div>
      )}
    </article>
  );
});

function PrivateNote({ text }: { text: string }) {
  return (
    <div className="private-note">
      <Icon name="lock" size={13} />
      <span>
        <span className="sr-only">Private note to the narrator: </span>
        {text}
      </span>
    </div>
  );
}

function EditBox({
  initial,
  hint,
  onCancel,
  onSave,
}: {
  initial: string;
  hint?: string;
  onCancel: () => void;
  onSave: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  // The box is taller than the text it replaces, so bring Save and Cancel into view.
  useEffect(() => {
    wrap.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <div className="edit-box" ref={wrap}>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
        }}
        aria-label="Edit the text"
        autoFocus
        rows={Math.min(18, Math.max(4, text.split("\n").length + 1))}
      />
      {hint && <p className="fine">{hint}</p>}
      <div className="row">
        <Button
          look="primary"
          small
          disabled={saving || !text.trim() || text === initial}
          onClick={() => {
            setSaving(true);
            void onSave(text).finally(() => setSaving(false));
          }}
        >
          Save
        </Button>
        <Button small onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

// ---- what the narrator wrote --------------------------------------------------------------

const NarratorMessage = memo(function NarratorMessage({
  message: m,
  liveText,
  knownNames,
  isLast,
  canRewrite,
  selected,
  editing,
  canAct,
  setEditing,
  actions,
}: {
  message: StoryMessage;
  /** The words so far while this reply is being written, otherwise null. */
  liveText: string | null;
  knownNames: readonly string[];
  isLast: boolean;
  /** The latest reply, and its scene is still the current one. */
  canRewrite: boolean;
  selected: boolean;
  editing: boolean;
  canAct: boolean;
  setEditing: (id: number | null) => void;
  actions: TranscriptActions;
}) {
  const onEdit = (): void => setEditing(m.id);
  const onCancel = (): void => setEditing(null);
  const onSave = async (text: string): Promise<void> => {
    if (await actions.saveEdit(m.id, text)) setEditing(null);
  };
  const v = m.variant;
  const writing = liveText !== null || v?.status === "writing";
  const text = liveText ?? m.text;
  const failure = v?.failure ?? null;
  const failed = v?.status === "failed";
  const newFaces = useMemo(
    () =>
      isLast && !writing && !failed
        ? speakersIn(text, knownNames).filter((s) => !knownNames.some((k) => k.toLowerCase() === s.toLowerCase()))
        : [],
    [isLast, writing, failed, text, knownNames],
  );

  return (
    <article className={cx("msg", "msg-narrator", selected && "msg-selected")} aria-label="Narrator" aria-busy={writing}>
      {m.note && <PrivateNote text={m.note} />}

      {editing ? (
        <EditBox
          initial={m.text}
          hint="Start a paragraph with a name in square brackets, like [Nine Coins], to make that person speak. The narrator's own version is kept."
          onCancel={onCancel}
          onSave={onSave}
        />
      ) : writing && !text.trim() ? (
        <div className="thinking">
          <Spinner label="The narrator is writing" />
          The narrator is thinking…
        </div>
      ) : (
        text.trim() && <StoryText text={text} knownNames={knownNames} streaming={writing} />
      )}

      {failed && failure && !editing && (
        <div className="msg-failed" style={text.trim() ? { marginTop: "0.9rem" } : undefined}>
          <FailureView failure={failure} />
          <div className="row" style={{ marginTop: "0.8rem" }}>
            {canRewrite && (
              <Button look="primary" small icon="again" onClick={actions.regenerate} disabled={!canAct}>
                Try again
              </Button>
            )}
            {SETTINGS_KINDS.has(failure.kind) && <a href={href.settings()}>Open Settings</a>}
          </div>
        </div>
      )}

      {!writing && !editing && !failed && (
        <>
          {failure?.kind === "cut_off" && (
            <div className="cut-note">
              <Icon name="warn" size={14} />
              <span>This reply hit the length limit and stops early. Press Continue to carry on from here.</span>
            </div>
          )}
          {(m.variantCount > 1 || v?.status === "stopped" || v?.edited || newFaces.length > 0) && (
            <div className="msg-foot">
              {m.variantCount > 1 && (
                <span className="versions">
                  <IconButton
                    icon="back"
                    label="Earlier version"
                    disabled={!canRewrite || !canAct || m.variantIndex === 0}
                    onClick={() => actions.chooseVersion(m.id, m.variantIndex - 1)}
                  />
                  <span aria-live="polite">
                    Version {m.variantIndex + 1} of {m.variantCount}
                  </span>
                  <IconButton
                    icon="forward"
                    label="Later version"
                    disabled={!canRewrite || !canAct || m.variantIndex >= m.variantCount - 1}
                    onClick={() => actions.chooseVersion(m.id, m.variantIndex + 1)}
                  />
                </span>
              )}
              {v?.edited && <span>Edited by you</span>}
              {v?.status === "stopped" && <span>Stopped early</span>}
              {newFaces.map((name) => (
                <button key={name} type="button" className="chip" onClick={() => actions.addNewFace(name)}>
                  <Icon name="plus" size={12} />
                  New face: {name}. Add them to this world
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {!writing && !editing && (
        <div className="msg-tools">
          {canAct && !failed && <IconButton icon="pencil" label="Edit this reply" onClick={onEdit} />}
          <IconButton icon="info" label="Show the facts about this reply" onClick={() => actions.select(m.id)} />
        </div>
      )}
    </article>
  );
});
