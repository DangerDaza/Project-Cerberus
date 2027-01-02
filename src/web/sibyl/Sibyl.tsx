// Sibyl: you ask, she suggests, and you keep what you like.
//
// The box to write in stands at the top with the newest answer right under
// it, and older ones below. So an answer comes up where the player is
// looking and nothing has to move the page to it. The same part is a page of
// its own on a phone, and stands beside another page where there is room.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { LoreKnown } from "../../shared/lore.ts";
import { SIBYL_LIMITS, SIBYL_STATE_WORDS, type SibylCard, type SibylClash, type SibylEdit, type SibylTurn, type SibylView } from "../../shared/sibyl.ts";
import { messageOf } from "../api.ts";
import { href, useApp } from "../App.tsx";
import { MOVED_PARTS, partWord as wordOf } from "../screens/settingsOrder.ts";
import { useUnsaved } from "../leaving.tsx";
import { Button, Field, Loading, Modal, Notice, Spinner } from "../ui.tsx";
import { sibylApi } from "./api.ts";
import figure from "./figure.webp";
import "./sibyl.css";

/** From this width on, she fits beside a page. */
const BESIDE = "(min-width: 1300px)";

export function useRoomBeside(): boolean {
  const [room, setRoom] = useState(() => window.matchMedia(BESIDE).matches);
  useEffect(() => {
    const media = window.matchMedia(BESIDE);
    const on = (): void => setRoom(media.matches);
    media.addEventListener("change", on);
    return () => media.removeEventListener("change", on);
  }, []);
  return room;
}

/** What was being written to her in each world, so that looking something up on another page loses none of it. */
const drafts = new Map<string, string>();

const ASKS = [
  "Make a lorebook for a thieves' guild: its ranks, its rules, and who it answers to.",
  "Read through my lorebooks and tell me where two entries disagree.",
  "Add the innkeeper from my last story to Characters, as the story shows them.",
  "Write an entry on the winter festival, and let only the older people know how it began.",
  "The narrator goes on too long. Make the replies shorter.",
];

const WHAT: Record<SibylCard["kind"], string> = {
  make_book: "New lorebook",
  change_book: "Change to a lorebook",
  delete_book: "Delete a lorebook",
  make_entry: "New entry",
  change_entry: "Change to an entry",
  delete_entry: "Delete an entry",
  make_person: "New character",
  change_person: "Change to a person",
  delete_person: "Delete a person",
  make_place: "New place",
  change_place: "Change to a place",
  delete_place: "Delete a place",
  change_setting: "Change to a setting",
};

const canKeep = (c: SibylCard): boolean => (c.state === "waiting" || c.state === "undone") && !c.stuck;
const deletes = (c: SibylCard): boolean => c.kind.startsWith("delete");

export function Sibyl({ worldId, onKept }: { worldId: string; onKept: () => void }) {
  const settings = href.settings();
  const { refreshApp } = useApp();
  const [view, setView] = useState<SibylView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState(() => drafts.get(worldId) ?? "");
  const [working, setWorking] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [said, setSaid] = useState<string[]>([]);
  const [clash, setClash] = useState<{ lot: number; clashes: SibylClash[] } | null>(null);
  const [clearing, setClearing] = useState(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const next = await sibylApi.view(worldId);
      if (!alive.current) return;
      setView(next);
      setError(null);
    } catch (err) {
      if (alive.current) setError(messageOf(err));
    }
  }, [worldId]);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  // She works on the server. While she does, this looks in on her.
  const busy = view?.busy === true;
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void load(), 900);
    return () => window.clearInterval(timer);
  }, [busy, load]);

  const write = (next: string): void => {
    setText(next);
    drafts.set(worldId, next);
  };

  /** One thing at a time, and what went wrong said where it was pressed. */
  const act = async (what: () => Promise<SibylView | void>): Promise<boolean> => {
    setWorking(true);
    setTrouble(null);
    setSaid([]);
    try {
      const next = await what();
      if (next) setView(next);
      return true;
    } catch (err) {
      setTrouble(messageOf(err));
      // What is on the screen may be what was wrong with it.
      void load();
      return false;
    } finally {
      setWorking(false);
    }
  };

  const ask = async (e?: FormEvent): Promise<void> => {
    e?.preventDefault();
    const asked = text.trim();
    if (!asked || busy || working) return;
    if (await act(() => sibylApi.ask(worldId, asked))) write("");
  };
  const keep = (cards: SibylCard[]): Promise<boolean> =>
    act(async () => {
      const next = await sibylApi.keep(worldId, cards.map((c) => ({ id: c.id, stamp: c.stamp })));
      onKept();
      if (cards.some((c) => c.kind === "change_setting")) await refreshApp();
      return next;
    });
  const undo = (lot: number, changed: "ask" | "back" | "leave"): Promise<boolean> =>
    act(async () => {
      const done = await sibylApi.undo(worldId, lot, changed);
      if (done.clashes.length > 0) {
        setClash({ lot, clashes: done.clashes });
        return;
      }
      setClash(null);
      onKept();
      await refreshApp();
      setView(done.view);
      setSaid(done.left);
    });

  if (error && !view) {
    return (
      <Notice>
        <p>{error}</p>
        <p>
          <Button onClick={() => void load()}>Try again</Button>
        </p>
      </Notice>
    );
  }
  if (!view) return <Loading what="Sibyl" />;

  // Newest first, each answer under what it answers.
  const talks: SibylTurn[][] = [];
  for (const t of view.turns) {
    if (t.from === "you" || talks.length === 0) talks.push([t]);
    else talks.at(-1)!.push(t);
  }
  talks.reverse();

  return (
    <div className="sibyl" data-sibyl data-busy={busy || undefined}>
      {!view.ready && (
        <Notice kind="info">
          No AI is connected yet, so she can't answer. <a href={`${settings}/connections`}>Connect one in Settings</a> first.
        </Notice>
      )}
      <form className="sibyl-ask" onSubmit={(e) => void ask(e)}>
        <Figure thinking={busy} />
        <Field label="What would you like made or changed?">
          <textarea
            rows={3}
            value={text}
            maxLength={SIBYL_LIMITS.ask}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || window.matchMedia("(pointer: coarse)").matches) return;
              e.preventDefault();
              void ask();
            }}
          />
        </Field>
        <div className="row">
          {busy ? (
            <>
              <Button disabled={working} onClick={() => void act(() => sibylApi.stop(worldId))}>
                Stop
              </Button>
              <span className="muted">
                <Spinner label="She is working on it" /> She is working on it. You can go elsewhere meanwhile.
              </span>
            </>
          ) : (
            <Button look="primary" type="submit" disabled={!text.trim() || !view.ready || working}>
              Ask
            </Button>
          )}
        </div>
      </form>

      {trouble && <Notice onDismiss={() => setTrouble(null)}>{trouble}</Notice>}
      {said.length > 0 && (
        <Notice kind="info" onDismiss={() => setSaid([])}>
          {said.map((s) => (
            <p key={s}>{s}</p>
          ))}
        </Notice>
      )}

      {talks.length === 0 && (
        <div className="section">
          <p className="muted">She can make people, places and lorebooks for this world, change them and read through them, and change the app's settings. You see everything before it is saved, and you can take it back after. Things to ask:</p>
          <div className="sibyl-asks">
            {ASKS.map((a) => (
              <Button key={a} onClick={() => write(a)}>
                {a}
              </Button>
            ))}
          </div>
        </div>
      )}

      {talks.map((talk) => (
        <section key={talk[0]!.id} className="sibyl-talk" aria-label={talk[0]!.from === "you" ? "What you asked" : "Sibyl"}>
          {talk.map((t) => (
            <Turn
              key={t.id}
              turn={t}
              worldId={worldId}
              people={view.people}
              working={working}
              busy={busy}
              onAgain={() => void act(() => sibylApi.again(worldId))}
              onKeep={(cards) => void keep(cards)}
              onUndo={(lot) => void undo(lot, "ask")}
              onPass={(card, back) => void act(() => sibylApi.pass(worldId, [card.id], back))}
              onEdit={(card, edit) => act(() => sibylApi.edit(worldId, card.id, edit))}
            />
          ))}
        </section>
      ))}

      {talks.length > 0 && !busy && (
        <p>
          <Button look="quiet" small onClick={() => setClearing(true)}>
            Start a new talk
          </Button>
        </p>
      )}

      {clash && (
        <Modal
          title="You changed this since"
          onClose={() => setClash(null)}
          footer={
            <>
              <Button look="primary" disabled={working} onClick={() => void undo(clash.lot, "leave")}>
                Leave what I changed
              </Button>
              <Button look="danger" disabled={working} onClick={() => void undo(clash.lot, "back")}>
                Take it all back
              </Button>
              <Button onClick={() => setClash(null)}>Cancel</Button>
            </>
          }
        >
          {trouble && <Notice>{trouble}</Notice>}
          <p>Nothing was taken back yet. Taking all of it back would lose your own changes to this. Leaving it takes back only the rest.</p>
          {clash.clashes.map((c) => (
            <div key={c.title} className="sibyl-rows" data-clash>
              <h4>{c.title}</h4>
              <Row label="As it is now" text={c.now} />
              <Row label="Taken back, it would be" text={c.back} />
            </div>
          ))}
        </Modal>
      )}
      {clearing && (
        <Modal
          title="Start a new talk?"
          onClose={() => setClearing(false)}
          footer={
            <>
              <Button
                look="danger"
                disabled={working}
                onClick={() => {
                  void act(() => sibylApi.clear(worldId)).then((ok) => ok && setClearing(false));
                }}
              >
                Start a new one
              </Button>
              <Button onClick={() => setClearing(false)}>Keep this one</Button>
            </>
          }
        >
          {trouble && <Notice>{trouble}</Notice>}
          <p>What you asked and what she suggested goes from here. Everything you kept stays in your world, but it can no longer be taken back with Undo.</p>
        </Modal>
      )}
    </div>
  );
}

/** Herself, standing behind the box. What she is doing is said in words beside the button, so this is only to look at. */
function Figure({ thinking }: { thinking: boolean }) {
  return <span className="sibyl-figure" data-doing={thinking ? "thinking" : "idle"} style={{ backgroundImage: `url(${figure})` }} aria-hidden="true" />;
}

/** What Settings calls a part. A card kept before a part moved still names where the setting is now. */
const partWord = (id: string): string => wordOf(MOVED_PARTS[id] ?? id);

function Row({ label, text }: { label: string; text: string }) {
  return (
    <div className="sibyl-row">
      <span className="field-label">{label}</span>
      <span className="sibyl-text">{text}</span>
    </div>
  );
}

function Turn({
  turn,
  worldId,
  people,
  working,
  busy,
  onAgain,
  onKeep,
  onUndo,
  onPass,
  onEdit,
}: {
  turn: SibylTurn;
  worldId: string;
  people: SibylView["people"];
  working: boolean;
  busy: boolean;
  onAgain: () => void;
  onKeep: (cards: SibylCard[]) => void;
  onUndo: (lot: number) => void;
  onPass: (card: SibylCard, back: boolean) => void;
  onEdit: (card: SibylCard, edit: SibylEdit) => Promise<boolean>;
}) {
  const settings = href.settings();
  const [editing, setEditing] = useState<string | null>(null);
  if (turn.from === "you") {
    return (
      <>
        <p className="sibyl-you">{turn.text}</p>
        {turn.trouble && (
          <Notice>
            <p>{turn.trouble}</p>
            <p>
              <Button disabled={working || busy} onClick={onAgain}>
                Ask again
              </Button>
            </p>
          </Notice>
        )}
      </>
    );
  }
  const together = turn.cards.filter((c) => canKeep(c) && !deletes(c));
  return (
    <div className="sibyl-answer">
      <p className="sibyl-said">{turn.text}</p>
      {turn.refused.length > 0 && (
        <div className="fine" data-refused>
          <p>Left out:</p>
          <ul>
            {turn.refused.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      {turn.parts.length > 0 && (
        <p className="row" data-parts>
          {turn.parts.map((id) => (
            <a key={id} href={`${settings}/${id}`}>
              Settings, {partWord(id)}
            </a>
          ))}
        </p>
      )}
      {together.length > 1 && editing === null && (
        <p>
          <Button look="primary" disabled={working} onClick={() => onKeep(together)}>
            Keep all {together.length}
          </Button>
        </p>
      )}
      {turn.lots
        .filter((l) => l.state === "kept")
        .map((l) => (
          <p key={l.id} className="row" data-lot={l.id}>
            <span className="muted">{l.cards.length === 1 ? "You kept one." : `You kept ${l.cards.length} together.`}</span>
            <Button disabled={working} onClick={() => onUndo(l.id)}>
              Undo
            </Button>
          </p>
        ))}
      {turn.cards.map((c) => (
        <Card
          key={c.id}
          card={c}
          worldId={worldId}
          people={people}
          working={working}
          editing={editing === c.id}
          onEditing={(on) => setEditing(on ? c.id : null)}
          onKeep={() => onKeep([c])}
          onPass={(back) => onPass(c, back)}
          onEdit={async (edit) => {
            if (await onEdit(c, edit)) setEditing(null);
          }}
        />
      ))}
    </div>
  );
}

function Card({
  card,
  worldId,
  people,
  working,
  editing,
  onEditing,
  onKeep,
  onPass,
  onEdit,
}: {
  card: SibylCard;
  worldId: string;
  people: SibylView["people"];
  working: boolean;
  editing: boolean;
  onEditing: (on: boolean) => void;
  onKeep: () => void;
  onPass: (back: boolean) => void;
  onEdit: (edit: SibylEdit) => Promise<void>;
}) {
  const waits = card.state === "waiting" || card.state === "undone";
  // What came to nothing takes one line: its words are in the way of the ones that still count.
  const short = card.state === "passed" || card.state === "replaced";
  return (
    <article className="sibyl-card" data-card={card.kind} data-state={card.state} aria-label={`${WHAT[card.kind]}: ${card.title}`}>
      <div className="sibyl-card-head">
        <span className="field-label">
          {WHAT[card.kind]}
          {card.book && ` in ${card.book}`}
        </span>
        <h4>{card.title}</h4>
        <span className="badge">{card.kind === "change_setting" && card.state === "waiting" ? "Not set yet" : SIBYL_STATE_WORDS[card.state]}</span>
      </div>
      {editing ? (
        <EditCard card={card} people={people} working={working} onSave={onEdit} onClose={() => onEditing(false)} />
      ) : (
        <>
          {!short && (
            <div className="sibyl-rows">
              {card.rows.map((r) =>
                r.was === null ? (
                  <Row key={r.label} label={r.label} text={r.now} />
                ) : (
                  <div key={r.label} className="sibyl-change">
                    <Row label={`${r.label}, before`} text={r.was} />
                    <Row label={`${r.label}, after`} text={r.now} />
                  </div>
                ),
              )}
            </div>
          )}
          {waits && card.note && <p className="fine">{card.note}</p>}
          {waits && card.needs && <p className="fine">Its book is new too. Keeping this makes the book as well.</p>}
          {waits && card.stuck && <p className="fine">This can't be kept. {card.stuck}</p>}
          {waits && deletes(card) && !card.stuck && <p className="fine">Undo brings it back whole, for as long as this talk is here.</p>}
          <div className="row">
            {waits && !card.stuck && (
              <Button look={deletes(card) ? "danger" : "default"} disabled={working} onClick={onKeep} aria-label={`${deletes(card) ? "Delete" : "Keep"} ${card.title}`}>
                {deletes(card) ? "Delete it" : "Keep"}
              </Button>
            )}
            {waits && !card.stuck && card.edit && (
              <Button disabled={working} onClick={() => onEditing(true)} aria-label={`Change ${card.title}`}>
                Change
              </Button>
            )}
            {card.state === "waiting" && (
              <Button look="quiet" disabled={working} onClick={() => onPass(false)} aria-label={`Pass over ${card.title}`}>
                Pass over
              </Button>
            )}
            {card.state === "passed" && (
              <Button look="quiet" small disabled={working} onClick={() => onPass(true)} aria-label={`Bring back ${card.title}`}>
                Bring it back
              </Button>
            )}
            {card.at && <WayTo at={card.at} worldId={worldId} />}
          </div>
        </>
      )}
    </article>
  );
}

const PAGE = { people: "See Characters", places: "See Places", about: "See it in About" } as const;

/** The way to what a card made or changed. */
function WayTo({ at, worldId }: { at: NonNullable<SibylCard["at"]>; worldId: string }) {
  const settings = href.settings();
  if ("part" in at) return <a href={`${settings}/${at.part}`}>See it in Settings</a>;
  if ("page" in at) return <a href={href.world(worldId, at.page)}>{PAGE[at.page]}</a>;
  return <a href={href.lore(worldId, at.bookId, at.entryId ?? undefined)}>Open it</a>;
}

const KNOWN: [LoreKnown, string][] = [
  ["all", "Anyone might know it"],
  ["some", "Only the people ticked below"],
  ["none", "Nobody in the story: it is for the narrator alone"],
];

/** The player's own hand in a card, before it is kept. */
function EditCard({ card, people, working, onSave, onClose }: { card: SibylCard; people: SibylView["people"]; working: boolean; onSave: (edit: SibylEdit) => Promise<void>; onClose: () => void }) {
  const first = card.edit!;
  const [edit, setEdit] = useState<SibylEdit>(first);
  const [keys, setKeys] = useState((first.keys ?? []).join(", "));
  const changed = JSON.stringify(edit) !== JSON.stringify(first) || keys !== (first.keys ?? []).join(", ");
  useUnsaved(changed);
  const set = (change: SibylEdit): void => setEdit((e) => ({ ...e, ...change }));
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        // A keyword written /like, this/ holds its comma.
        void onSave({ ...edit, ...(first.keys ? { keys: keys === (first.keys ?? []).join(", ") ? first.keys : (keys.match(/\s*\/(?:\\.|[^/\\])+\/[a-z]*\s*|[^,]+/g) ?? []).map((k) => k.trim()).filter(Boolean) } : {}) });
      }}
    >
      {edit.words?.map((w, i) => (
        <Field key={w.key} label={w.label}>
          {w.long ? (
            <textarea rows={4} value={w.value} onChange={(e) => set({ words: edit.words!.with(i, { ...w, value: e.target.value }) })} />
          ) : (
            <input type="text" value={w.value} onChange={(e) => set({ words: edit.words!.with(i, { ...w, value: e.target.value }) })} />
          )}
        </Field>
      ))}
      {edit.setting?.range &&
        (["at least", "at most"] as const).map((end, i) => (
          <Field key={end} label={`${card.title}: ${end}`} hint={`A whole number of ${edit.setting!.unit} from ${edit.setting!.min} to ${edit.setting!.max}.`}>
            <input type="number" min={edit.setting!.min} max={edit.setting!.max} value={edit.setting!.value.split(" to ")[i] ?? ""} onChange={(e) => set({ setting: { ...edit.setting!, value: [0, 1].map((n) => (n === i ? e.target.value : (edit.setting!.value.split(" to ")[n] ?? ""))).join(" to ") } })} />
          </Field>
        ))}
      {edit.setting && !edit.setting.range && (
        <Field label={card.title} {...(edit.setting.options ? {} : { hint: `A whole number from ${edit.setting.min} to ${edit.setting.max}.` })}>
          {edit.setting.options ? (
            <select value={edit.setting.value} onChange={(e) => set({ setting: { ...edit.setting!, value: e.target.value } })}>
              {edit.setting.options.map(([id, word]) => (
                <option key={id} value={id}>
                  {word}
                </option>
              ))}
            </select>
          ) : (
            <input type="number" min={edit.setting.min} max={edit.setting.max} value={edit.setting.value} onChange={(e) => set({ setting: { ...edit.setting!, value: e.target.value } })} />
          )}
        </Field>
      )}
      {edit.name !== undefined && (
        <Field label="Name">
          <input type="text" value={edit.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
      )}
      {edit.title !== undefined && (
        <Field label="Title">
          <input type="text" value={edit.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
      )}
      {edit.text !== undefined && (
        <Field label="What the narrator is told">
          <textarea rows={8} value={edit.text} onChange={(e) => set({ text: e.target.value })} />
        </Field>
      )}
      {first.keys !== undefined && (
        <Field label="Keywords" hint="With a comma between them.">
          <input type="text" value={keys} onChange={(e) => setKeys(e.target.value)} />
        </Field>
      )}
      {edit.always !== undefined && (
        <label className="check">
          <input type="checkbox" checked={edit.always} onChange={(e) => set({ always: e.target.checked })} />
          <span>Told with every reply</span>
        </label>
      )}
      {edit.known !== undefined && (
        <Field label="Who knows it">
          <select value={edit.known} onChange={(e) => set({ known: e.target.value as LoreKnown })}>
            {KNOWN.map(([id, word]) => (
              <option key={id} value={id}>
                {word}
              </option>
            ))}
          </select>
        </Field>
      )}
      {(edit.known === "some" || (edit.known === undefined && edit.knowerIds !== undefined)) && (
        <fieldset className="field">
          <legend className="field-label">The people who know it</legend>
          {people.map((p) => (
            <label key={p.id} className="check">
              <input
                type="checkbox"
                checked={edit.knowerIds?.includes(p.id) ?? false}
                onChange={(e) => set({ knowerIds: e.target.checked ? [...(edit.knowerIds ?? []), p.id] : (edit.knowerIds ?? []).filter((id) => id !== p.id) })}
              />
              <span>{p.name}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="row">
        <Button look="primary" type="submit" disabled={working}>
          Done
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
