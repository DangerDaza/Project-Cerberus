// A preset as one list of panels, top to bottom in the order the narrator
// reads everything it is sent.
//
// The preset's own panels can each be switched on or off, opened to see and
// change what is inside, and moved: by dragging the handle, or with the up
// and down buttons, which is how it is done on a phone and from a keyboard.
//
// The app's own parts stand in the same list so it is plain where a panel
// lands among them. They open to a description of what they are. They never
// show what was sent: that is the same words for every world and every
// story, so nothing a story keeps from the player can be read off this page.

import { useState, type DragEvent, type ReactNode } from "react";
import { PRESET_LIMITS, SWITCHES, type Patch, type PresetInput } from "../../shared/presets.ts";
import { canNudge, isStandardOrder, movePanel, nudgePanel, panelsOf, PLACE_WORDS, PLACES, standardOrder, togglePanel, type Panel, type Place } from "../../shared/presetpanels.ts";
import { clashOf } from "../../shared/stpreset.ts";
import { Button, Field, Notice } from "../ui.tsx";

type Change = (next: (was: PresetInput) => PresetInput) => void;

/** A plain word of caution under text that looks like it would pull against the app. It stops nothing. */
export function Warning({ text }: { text: string }) {
  const why = clashOf(text);
  if (!why) return null;
  return <Notice kind="info">This may pull against Cerberus. {why} You can still use it.</Notice>;
}

/** The app's own parts, by where they stand among the preset's places. Words only: the same for every world. */
const APP_PARTS: Record<"top" | Place | "end", { name: string; about: string }[]> = {
  top: [
    { name: "The narrator's rules", about: "What a narrator in Cerberus does and does not do. The same for every world, and not part of a preset. They can be changed under Settings, in the prompts Cerberus runs on." },
    { name: "The world", about: "What this world is, and its places. Written on the world's own pages." },
  ],
  style: [
    { name: 'The world\'s own "How it should be written" line', about: "Written on the world's About page. It comes right after your panels above, and wins where it differs from them." },
    { name: "The world's lorebooks, the cast and everyone else in the world", about: "Who people are, as their pages have them, and what the lorebooks always say." },
    { name: "The story so far", about: "Every scene up to now. This is the long part, and the reason order matters: what stands above it reads the same from reply to reply and is re-read at the cheaper price." },
    {
      name: "What Cerberus adds for this reply",
      about: "What is remembered for this moment, the hour and the place, what people here know and carry, and what is going on in the world. It is put together anew for every reply.",
    },
    { name: "What the people here must and cannot do for now", about: "The conditions of each person in the scene. Your panels below are read in one place with them, and a person's own condition wins." },
  ],
  people: [{ name: "Fights, spells and what happens next", about: "In a world played by the rule book, what the dice have decided. In any world, what happens in this reply when something has been set to happen." }],
  last: [],
  end: [{ name: "Reply length, and your private note", about: "How long a reply should be, from Settings, and anything you wrote to the narrator beside your line. The very last thing read." }],
};

function AppPart({ name, about }: { name: string; about: string }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="preset-panel preset-panel-app" data-app-panel={name}>
      <div className="preset-panel-head">
        <span className="preset-panel-fixed" aria-hidden="true" />
        <button type="button" className="preset-panel-name" aria-expanded={open} onClick={() => setOpen(!open)}>
          {name} <span className="badge">Cerberus</span>
        </button>
      </div>
      {open && <p className="preset-panel-body muted">{about}</p>}
    </li>
  );
}

const firstWords = (text: string): string => {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > 110 ? `${one.slice(0, 107)}...` : one;
};

export function PanelList({ p, change }: { p: PresetInput; change: Change }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  // What is being dragged, and where it would land.
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ place: Place; index: number } | null>(null);
  const by = panelsOf(p);
  const direct = p.panel === "direct";
  const noun = direct ? "entry" : "patch";

  const toggleOpen = (id: string): void =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const setPatch = (id: string, patch: Partial<Patch>): void => change((was) => ({ ...was, patches: was.patches.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const setOwn = (id: string, words: string | undefined): void =>
    change((was) => {
      const own = { ...was.own };
      if (words === undefined) delete own[id];
      else own[id] = words;
      // Writing your own wording for a switch switches it on: that is what it is for.
      return { ...was, own, switches: words !== undefined && !was.switches.includes(id) ? [...was.switches, id] : was.switches };
    });
  const addPatch = (): void => {
    let n = p.patches.length + 1;
    while (p.patches.some((x) => x.id === `patch${n}`)) n++;
    const id = `patch${n}`;
    change((was) => ({ ...was, patches: [...was.patches, { id, name: "", text: "", on: true, where: "style" }] }));
    setOpen((was) => new Set(was).add(`patch:${id}`));
  };

  const drop = (e: DragEvent): void => {
    e.preventDefault();
    if (drag && over) {
      // The index is counted with the dragged panel still in the list; taken out, everything after it is one higher up.
      const from = by[over.place].findIndex((x) => x.id === drag);
      const index = from >= 0 && from < over.index ? over.index - 1 : over.index;
      change((was) => movePanel(was, drag, over.place, index));
    }
    setDrag(null);
    setOver(null);
  };
  const overRow = (e: DragEvent, place: Place, index: number): void => {
    if (!drag) return;
    e.preventDefault();
    const box = e.currentTarget.getBoundingClientRect();
    const after = e.clientY > box.top + box.height / 2;
    const next = { place, index: index + (after ? 1 : 0) };
    if (over?.place !== next.place || over.index !== next.index) setOver(next);
  };

  const editor = (panel: Panel): ReactNode => {
    if (panel.kind === "pov")
      return (
        <div className="row">
          <Field label="Who is the player's character">
            <select value={p.pov} onChange={(e) => change((was) => ({ ...was, pov: e.target.value as PresetInput["pov"] }))}>
              <option value="">"You" (as usual)</option>
              <option value="third">By name: he, she, they</option>
            </select>
          </Field>
          <Field label="Tense">
            <select value={p.tense} onChange={(e) => change((was) => ({ ...was, tense: e.target.value as PresetInput["tense"] }))}>
              <option value="">Present (as usual)</option>
              <option value="past">Past</option>
            </select>
          </Field>
        </div>
      );
    if (panel.kind === "speech")
      return (
        <Field label="How much people talk">
          <select value={p.speech} onChange={(e) => change((was) => ({ ...was, speech: e.target.value as PresetInput["speech"] }))}>
            <option value="">As the moment asks</option>
            <option value="much">A lot</option>
            <option value="little">Little</option>
          </select>
        </Field>
      );
    if (panel.kind === "switch") {
      const sw = SWITCHES.find((s) => `sw:${s.id}` === panel.id)!;
      return p.own[sw.id] === undefined ? (
        <>
          <pre className="preset-words">{sw.tells}</pre>
          <div className="row">
            <Button small look="quiet" onClick={() => setOwn(sw.id, sw.tells)}>
              Use my own wording
            </Button>
          </div>
        </>
      ) : (
        <>
          <textarea aria-label={`My wording for: ${sw.label}`} value={p.own[sw.id]} onChange={(e) => setOwn(sw.id, e.target.value)} rows={3} maxLength={PRESET_LIMITS.own} />
          <Warning text={p.own[sw.id] ?? ""} />
          <div className="row">
            <Button small look="quiet" onClick={() => setOwn(sw.id, undefined)}>
              Back to the standard wording
            </Button>
          </div>
        </>
      );
    }
    if (panel.kind === "patch") {
      const patch = p.patches.find((x) => `patch:${x.id}` === panel.id)!;
      return (
        <>
          <Field label="Patch name">
            <input type="text" value={patch.name} onChange={(e) => setPatch(patch.id, { name: e.target.value })} maxLength={PRESET_LIMITS.name} />
          </Field>
          <Field label="What it says">
            <textarea value={patch.text} onChange={(e) => setPatch(patch.id, { text: e.target.value })} rows={4} maxLength={PRESET_LIMITS.patch} />
          </Field>
          <Warning text={patch.text} />
          <div className="row">
            <Button small look="quiet" onClick={() => change((was) => ({ ...was, patches: was.patches.filter((x) => x.id !== patch.id) }))}>
              Remove this {noun}
            </Button>
          </div>
        </>
      );
    }
    if (panel.kind === "prose")
      return (
        <Field label="The prose, in your own words" hint="Say what you want to see. A list of things to avoid tends to bring the next thing like them.">
          <textarea value={p.prose} onChange={(e) => change((was) => ({ ...was, prose: e.target.value }))} rows={7} maxLength={PRESET_LIMITS.prose} />
        </Field>
      );
    return (
      <Field label="Sex and violence, in your own words" hint="How openly each is written. Empty leaves it to the world and the moment.">
        <textarea value={p.tone} onChange={(e) => change((was) => ({ ...was, tone: e.target.value }))} rows={3} maxLength={PRESET_LIMITS.tone} />
      </Field>
    );
  };

  const row = (panel: Panel, index: number): ReactNode => {
    const isOpen = open.has(panel.id);
    const moved = panel.place !== panel.home;
    const says = panel.text ? firstWords(panel.text) : panel.kind === "pov" || panel.kind === "speech" ? "As usual: says nothing as it stands." : "Empty: says nothing yet.";
    const lands = over?.place === panel.place && drag !== null;
    return (
      <li
        key={panel.id}
        className="preset-panel"
        data-panel-id={panel.id}
        data-on={panel.on}
        data-dragging={drag === panel.id || undefined}
        data-drop={lands && over.index === index ? "before" : lands && over.index === index + 1 && index === by[panel.place].length - 1 ? "after" : undefined}
        {...(panel.kind === "switch" ? { "data-switch": panel.id.slice(3) } : {})}
        {...(panel.kind === "patch" ? { "data-patch": p.patches.find((x) => `patch:${x.id}` === panel.id)?.name ?? "" } : {})}
        onDragOver={(e) => overRow(e, panel.place, index)}
        onDrop={drop}
      >
        <div className="preset-panel-head">
          <span
            className="preset-panel-handle"
            draggable
            title="Drag to move"
            aria-hidden="true"
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", panel.name);
              setDrag(panel.id);
            }}
            onDragEnd={() => {
              setDrag(null);
              setOver(null);
            }}
          />
          <label className="check preset-panel-toggle">
            <input type="checkbox" checked={panel.on} onChange={(e) => change((was) => togglePanel(was, panel.id, e.target.checked))} />
            <span className="sr-only">{panel.name}: switched on</span>
          </label>
          <button type="button" className="preset-panel-name" aria-expanded={isOpen} onClick={() => toggleOpen(panel.id)}>
            {panel.name}
            {panel.kind === "switch" && panel.own && <span className="badge"> Your wording</span>}
            {moved && <span className="badge"> Moved</span>}
            {!isOpen && <span className="preset-panel-says">{says}</span>}
          </button>
          <span className="preset-panel-moves">
            <Button small look="quiet" aria-label="Move up" title="Move up" disabled={!canNudge(p, panel.id, -1)} onClick={() => change((was) => nudgePanel(was, panel.id, -1))}>
              <span aria-hidden="true">↑</span>
            </Button>
            <Button small look="quiet" aria-label="Move down" title="Move down" disabled={!canNudge(p, panel.id, 1)} onClick={() => change((was) => nudgePanel(was, panel.id, 1))}>
              <span aria-hidden="true">↓</span>
            </Button>
          </span>
        </div>
        {isOpen && (
          <div className="preset-panel-body form">
            {panel.hint && <p className="muted">{panel.hint}</p>}
            {editor(panel)}
            <Field label="Where the narrator reads it">
              <select value={panel.place} onChange={(e) => change((was) => movePanel(was, panel.id, e.target.value as Place, Number.MAX_SAFE_INTEGER))}>
                <option value="style">With the lasting notes on how to write</option>
                <option value="people">With the rules for the people here</option>
                <option value="last">Last, right before each reply</option>
              </select>
            </Field>
            {moved && (
              <p className="fine" data-panel-moved>
                Its standard place is "{PLACE_WORDS[panel.home].name}". {PLACE_WORDS[panel.place].cost || "Here it is read early, and weighs less by the time the narrator writes."}
              </p>
            )}
          </div>
        )}
      </li>
    );
  };

  const slot = (place: Place): ReactNode => {
    const list = by[place];
    const words = PLACE_WORDS[place];
    return (
      <li key={`slot-${place}`} className="preset-slot" data-slot={place}>
        <div
          className="preset-slot-head"
          data-drop={drag !== null && over?.place === place && over.index === 0 && list.length === 0 ? "after" : undefined}
          onDragOver={(e) => {
            if (!drag) return;
            e.preventDefault();
            if (over?.place !== place || over.index !== 0) setOver({ place, index: 0 });
          }}
          onDrop={drop}
        >
          <strong>Your panels: {words.name.charAt(0).toLowerCase() + words.name.slice(1)}</strong>
          <span className="field-hint">
            {words.about} {words.cost}
          </span>
          {list.length === 0 && <span className="field-hint">Nothing stands here. Move a panel here to have it read at this point.</span>}
        </div>
        {list.length > 0 && <ol className="preset-panels-in">{list.map(row)}</ol>}
      </li>
    );
  };

  const app = (at: keyof typeof APP_PARTS): ReactNode => APP_PARTS[at].map((x) => <AppPart key={x.name} {...x} />);
  const standard = isStandardOrder(p);

  return (
    <fieldset className="preset-group" data-panels>
      <legend>What the narrator reads, top to bottom</legend>
      <p className="muted">
        Each of your panels has a switch, opens to show what is inside, and can be moved: drag its handle, or use the arrows. The ones marked Cerberus are the app's own parts. They stay where they are, and open to say
        what they are.
      </p>
      <ol className="preset-panels" data-prompt-map>
        {app("top")}
        {slot("style")}
        {app("style")}
        {slot("people")}
        {app("people")}
        {slot("last")}
        {app("end")}
      </ol>
      <div className="row">
        {p.patches.length < PRESET_LIMITS.patches && <Button onClick={addPatch}>{direct ? "Add an entry" : "Add a patch"}</Button>}
        {!standard && (
          <Button look="quiet" onClick={() => change((was) => standardOrder(was))}>
            Standard order
          </Button>
        )}
      </div>
      {!standard && (
        <p className="fine" data-order-note>
          You have moved panels. A panel read later weighs more and is paid for in full with every reply; one read earlier costs less and weighs less. "Standard order" puts every panel back where it was, and changes no
          switch and no words.
        </p>
      )}
    </fieldset>
  );
}
