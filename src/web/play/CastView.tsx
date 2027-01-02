// Cast View: who is in the scene, beside the story as it is read. A column of
// pictures on a wide screen; on a narrow one a row of faces over the box you
// write in. A press on someone says how things stand with them.
//
// It only shows. What the scene is and who is in it are kept where they
// always were ("Who is here"), and every word here changes them there.

import { memo, useMemo, useState, type CSSProperties } from "react";
import { withoutEnemies } from "../../shared/enemies.ts";
import { colourOf, type ColourGround } from "../../shared/personcolour.ts";
import type { Person, PlayState } from "../../shared/types.ts";
import { LINE_LABEL, PERSON_LINES } from "../../shared/tracker.ts";
import { formatStoryTime } from "../../shared/time.ts";
import { href } from "../App.tsx";
import { Face } from "../pictures.tsx";
import { Button, Modal } from "../ui.tsx";
import type { SceneActions } from "./ScenePanel.tsx";

/** What is open over the story: someone's own sheet, or the list of who can be brought in. */
export type CastOpen = { person: number } | "bring" | null;

/** Everyone in the scene, whoever is played first, and those who have left it. */
function castOf(state: PlayState): { here: Person[]; gone: Person[] } {
  const byId = new Map(state.people.map((p) => [p.id, p]));
  const of = (present: boolean): Person[] => state.cast.filter((c) => c.present === present).flatMap((c) => byId.get(c.personId) ?? []);
  const you = (p: Person): number => (p.id === state.story.playerId ? 0 : 1);
  return { here: of(true).sort((a, b) => you(a) - you(b)), gone: of(false) };
}

interface CastProps {
  worldId: string;
  state: PlayState;
  colours: ColourGround;
  /** Who spoke last, by name. */
  speaking: string | null;
  onOpen: (open: CastOpen) => void;
}

const paint = (person: Person, colours: ColourGround): CSSProperties => ({ "--who": colourOf(person, person.name, colours) }) as CSSProperties;
const isSpeaking = (person: Person, speaking: string | null): boolean => speaking !== null && person.name.toLowerCase() === speaking.toLowerCase();

/** The column on a wide screen. */
export const CastColumn = memo(function CastColumn({ worldId, state, colours, speaking, onOpen }: CastProps) {
  const { here, gone } = castOf(state);
  const { scene, now } = state;
  const time = now?.storyTime ?? scene.storyTime;
  const facts = [now?.place || scene.place, time ? formatStoryTime(time, { short: true }) : "", now?.weather || scene.weather].filter(Boolean);
  return (
    <aside className="cast-col" aria-label="Cast View">
      <div className="cast-col-head">
        <strong>Cast View</strong>
        <span className="cast-count">{here.length}</span>
        <Button small look="quiet" aria-haspopup="dialog" onClick={() => onOpen("bring")}>
          + Bring in
        </Button>
      </div>
      {facts.length > 0 && (
        <a className="cast-scene" href={href.story(worldId, state.story.id, "who")}>
          {facts.map((f) => (
            <span key={f}>{f}</span>
          ))}
        </a>
      )}
      <div className="cast-cards">
        {here.map((p) => (
          <button
            key={p.id}
            type="button"
            className="cast-card"
            style={paint(p, colours)}
            aria-haspopup="dialog"
            aria-label={`About ${p.name}`}
            data-in-scene={p.name}
            data-now={isSpeaking(p, speaking) ? "" : undefined}
            onClick={() => onOpen({ person: p.id })}
          >
            <Face worldId={worldId} person={p} name={p.name} />
            <span className="cast-card-name">{p.name}</span>
            <span className="cast-tag">{p.id === state.story.playerId ? "You" : isSpeaking(p, speaking) ? "Speaking" : ""}</span>
          </button>
        ))}
      </div>
      {gone.length > 0 && (
        <div className="cast-gone">
          <span className="cast-tag">Left the scene</span>
          {gone.map((p) => (
            <Button key={p.id} small look="quiet" aria-haspopup="dialog" aria-label={`About ${p.name}`} onClick={() => onOpen({ person: p.id })}>
              {p.name}
            </Button>
          ))}
        </div>
      )}
    </aside>
  );
});

/** The row of faces on a narrow screen. */
export const CastRow = memo(function CastRow({ worldId, state, colours, speaking, onOpen }: CastProps) {
  const { here } = castOf(state);
  return (
    <div className="cast-row" role="group" aria-label="Who is in the scene">
      {here.map((p) => (
        <button
          key={p.id}
          type="button"
          className="cast-face"
          style={paint(p, colours)}
          aria-haspopup="dialog"
          aria-label={`About ${p.name}`}
          data-now={isSpeaking(p, speaking) ? "" : undefined}
          onClick={() => onOpen({ person: p.id })}
        >
          <Face worldId={worldId} person={p} name={p.name} />
        </button>
      ))}
      <button type="button" className="cast-face cast-plus" aria-haspopup="dialog" aria-label="Bring someone in" onClick={() => onOpen("bring")}>
        +
      </button>
    </div>
  );
});

/** What a press opens, over the story. */
export function CastSheet({
  open,
  worldId,
  state,
  colours,
  busy,
  actions,
  onNew,
  onOpen,
}: {
  open: CastOpen;
  worldId: string;
  state: PlayState;
  colours: ColourGround;
  busy: boolean;
  actions: SceneActions;
  /** Someone who is not in the world yet. */
  onNew: () => void;
  onOpen: (open: CastOpen) => void;
}) {
  if (open === null) return null;
  const close = (): void => onOpen(null);
  const setHere = (personId: number, present: boolean): void => {
    const before = state.cast.find((c) => c.personId === personId);
    void actions.setCast({ personId, present, state: before?.state ?? "" }).then((ok) => {
      if (ok) close();
    });
  };
  if (open === "bring") return <BringIn worldId={worldId} state={state} colours={colours} busy={busy} onPick={(id) => setHere(id, true)} onNew={onNew} onClose={close} />;

  const person = state.people.find((p) => p.id === open.person);
  if (!person) return null;
  const member = state.cast.find((c) => c.personId === person.id);
  const you = person.id === state.story.playerId;
  const tracked = state.now?.people.find((p) => p.personId === person.id);
  const lines = PERSON_LINES.flatMap((line) => {
    const text = tracked?.lines[line]?.text.trim();
    return text ? [{ label: LINE_LABEL[line], text }] : [];
  });
  if (lines.length === 0 && member?.state.trim()) lines.push({ label: "Right now", text: member.state });
  return (
    <Modal title={person.name} onClose={close}>
      <div className="cast-sheet" style={paint(person, colours)}>
        <Face worldId={worldId} person={person} name={person.name} />
        <div className="cast-sheet-words">
          {person.summary && <p>{person.summary}</p>}
          {lines.length > 0 ? (
            <dl className="facts">
              {lines.map((l) => (
                <div key={l.label} className="cast-fact">
                  <dt>{l.label}</dt>
                  <dd>{l.text}</dd>
                </div>
              ))}
            </dl>
          ) : (
            !you && <p className="muted">The story has not shown how they are yet.</p>
          )}
          <div className="row">
            {!you &&
              (member?.present ? (
                <Button disabled={busy} onClick={() => setHere(person.id, false)}>
                  They leave the scene
                </Button>
              ) : (
                <Button disabled={busy} onClick={() => setHere(person.id, true)}>
                  Bring them back
                </Button>
              ))}
            <a className="btn" href={href.story(worldId, state.story.id, "who")}>
              Who is here
            </a>
            <a className="btn" href={href.world(worldId, "people")}>
              Characters
            </a>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function BringIn({
  worldId,
  state,
  colours,
  busy,
  onPick,
  onNew,
  onClose,
}: {
  worldId: string;
  state: PlayState;
  colours: ColourGround;
  busy: boolean;
  onPick: (personId: number) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const [find, setFind] = useState("");
  const absent = useMemo(() => {
    const here = new Set(state.cast.filter((c) => c.present).map((c) => c.personId));
    return withoutEnemies(state.people).filter((p) => !here.has(p.id));
  }, [state.cast, state.people]);
  const want = find.trim().toLowerCase();
  const shown = want ? absent.filter((p) => `${p.name} ${p.summary}`.toLowerCase().includes(want)) : absent;
  return (
    <Modal title="Bring someone in" onClose={onClose} unsaved={false}>
      <div className="cast-bring">
        {absent.length > 6 && <input type="search" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find someone" placeholder="Find someone" />}
        <ul className="cast-bring-list">
          {shown.map((p) => (
            <li key={p.id}>
              <button type="button" className="cast-bring-one" style={paint(p, colours)} disabled={busy} onClick={() => onPick(p.id)}>
                <Face worldId={worldId} person={p} name={p.name} />
                <span>
                  <span className="cast-card-name">{p.name}</span>
                  {p.summary && <small>{p.summary}</small>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {shown.length === 0 && <p className="muted">{want ? "Nobody in this world matches that." : "Everyone in this world is in the scene."}</p>}
        <div className="row">
          <Button disabled={busy} onClick={onNew}>
            Someone new
          </Button>
        </div>
      </div>
    </Modal>
  );
}
