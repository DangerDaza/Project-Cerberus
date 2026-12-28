// Presets: named ways of writing that a world can be set to. This is the
// part of Settings that lists them, makes and changes them, saves one as a
// file to hand to someone, reads one back in, and brings one over from a
// SillyTavern preset file.

import { useRef, useState, type FormEvent } from "react";
import {
  EMPTY_PRESET,
  hasSampling,
  PRESET_LIMITS,
  presetFileName,
  presetFromFile,
  presetPeople,
  presetReminder,
  presetText,
  presetToFile,
  SAMPLING_LIMITS,
  withoutPanel,
  type Preset,
  type PresetInput,
  type Sampling,
} from "../../shared/presets.ts";
import {
  openPresetFile,
  PRESET_FILE_BYTES,
  presetFromSt,
  readStPreset,
  whyNoPreset,
  type StRead,
} from "../../shared/stpreset.ts";
import { api, messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { Button, Field, Modal, Notice } from "../ui.tsx";
import { PanelList } from "./PresetPanels.tsx";

/** What is open over the list. */
type Open =
  | { kind: "edit"; id: string | null; start: PresetInput; note?: string }
  | { kind: "st"; read: StRead; name: string }
  | { kind: "remove"; preset: Preset }
  | null;

const withoutId = (p: Preset): PresetInput => {
  const { id: _id, builtin: _builtin, ...rest } = p;
  return rest;
};

export function presetSummary(p: Preset): string {
  const bits: string[] = [];
  if (p.panel === "direct") {
    const on = p.patches.filter((x) => x.on).length;
    return `No panel: ${on} ${on === 1 ? "entry" : "entries"} sent as written${hasSampling(p.sampling) ? ", carries numbers for other AIs" : ""}`;
  }
  if (p.pov === "third") bits.push("third person");
  if (p.tense === "past") bits.push("past tense");
  if (p.speech === "much") bits.push("a lot of talk");
  if (p.speech === "little") bits.push("little talk");
  if (p.switches.length > 0)
    bits.push(
      `${p.switches.length} ${p.switches.length === 1 ? "switch" : "switches"} on`,
    );
  const patches =
    p.patches.filter((x) => x.on).length +
    Object.keys(p.own).filter((id) => p.switches.includes(id)).length;
  if (patches > 0)
    bits.push(`${patches} ${patches === 1 ? "patch" : "patches"} of your own`);
  if (p.tone) bits.push("sets a tone for sex and violence");
  if (hasSampling(p.sampling)) bits.push("carries numbers for other AIs");
  return bits.length > 0 ? bits.join(", ") : "Notes on the prose only";
}

function saveAsFile(p: Preset): void {
  const url = URL.createObjectURL(
    new Blob([presetToFile(p)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = presetFileName(p.name);
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function PresetsSection() {
  const { app, setApp } = useApp();
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const away = app.door === "outside";

  async function readFile(file: File | undefined): Promise<void> {
    if (picker.current) picker.current.value = "";
    if (!file) return;
    setError(null);
    if (file.size > PRESET_FILE_BYTES) {
      setError("That file is too large to be a preset.");
      return;
    }
    let opened: ReturnType<typeof openPresetFile>;
    try {
      opened = openPresetFile(new Uint8Array(await file.arrayBuffer()));
    } catch (err) {
      setError(messageOf(err));
      return;
    }
    if (!opened.ok) {
      setError(opened.why);
      return;
    }
    const { parsed } = opened;
    const own = presetFromFile(parsed);
    if (own) {
      setOpen({
        kind: "edit",
        id: null,
        start: own,
        note: "Read from the file. Nothing is kept until you save it.",
      });
      return;
    }
    const st = readStPreset(parsed);
    if (st) {
      setOpen({
        kind: "st",
        read: st,
        name: file.name.replace(/\.(json|settings)$/i, "").slice(0, PRESET_LIMITS.name),
      });
      return;
    }
    setError(whyNoPreset(parsed));
  }

  async function remove(p: Preset): Promise<void> {
    setError(null);
    try {
      setApp(await api.deletePreset(p.id));
      setOpen(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <section className="section" id="settings-presets" data-presets>
      <div className="section-head">
        <h3>Presets</h3>
        <div className="row">
          <Button
            onClick={() =>
              setOpen({ kind: "edit", id: null, start: EMPTY_PRESET })
            }
          >
            New preset
          </Button>
          {!away && (
            <>
              <input
                ref={picker}
                type="file"
                accept=".json,.settings,application/json"
                className="sr-only"
                aria-label="Choose a preset file"
                tabIndex={-1}
                onChange={(e) => void readFile(e.target.files?.[0])}
              />
              <Button onClick={() => picker.current?.click()}>
                Open a preset file
              </Button>
            </>
          )}
        </div>
      </div>
      <p className="muted">
        A preset is a set of switches for how the story is written, saved under
        a name, with room for your own notes. Each world picks one on its About
        page. What the narrator's job is stays the same whichever is picked.
        "Open a preset file" also takes a SillyTavern chat preset and shows you
        what of it can come over.
      </p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      <div className="card-list">
        {app.presets.map((p) => (
          <div className="card" key={p.id} data-preset={p.name}>
            <div className="conn">
              <div className="conn-main">
                <div className="conn-name">
                  {p.name}{" "}
                  {p.builtin && (
                    <span className="badge">Came with Cerberus</span>
                  )}
                </div>
                <div className="conn-detail">{p.about || presetSummary(p)}</div>
              </div>
              <div className="row">
                {p.builtin ? (
                  <Button
                    small
                    onClick={() =>
                      setOpen({
                        kind: "edit",
                        id: null,
                        start: { ...withoutId(p), name: `${p.name} (mine)` },
                      })
                    }
                  >
                    Copy
                  </Button>
                ) : (
                  <Button
                    small
                    onClick={() =>
                      setOpen({ kind: "edit", id: p.id, start: withoutId(p) })
                    }
                  >
                    Edit
                  </Button>
                )}
                <Button small onClick={() => saveAsFile(p)}>
                  Export as a file
                </Button>
                {!p.builtin && (
                  <Button
                    small
                    look="quiet"
                    onClick={() => setOpen({ kind: "remove", preset: p })}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {open?.kind === "edit" && (
        <PresetForm
          key={open.id ?? "new"}
          id={open.id}
          start={open.start}
          note={open.note}
          onClose={() => setOpen(null)}
          onSaved={(next) => {
            setApp(next);
            setOpen(null);
          }}
        />
      )}
      {open?.kind === "st" && (
        <StImport
          read={open.read}
          name={open.name}
          onClose={() => setOpen(null)}
          onMade={(preset, note) =>
            setOpen({ kind: "edit", id: null, start: preset, note })
          }
        />
      )}
      {open?.kind === "remove" && (
        <Modal
          title={`Remove "${open.preset.name}"?`}
          onClose={() => setOpen(null)}
          footer={
            <>
              <Button look="danger" onClick={() => void remove(open.preset)}>
                Remove it
              </Button>
              <Button onClick={() => setOpen(null)}>Keep it</Button>
            </>
          }
        >
          <p>
            A world that is set to it goes back to having no preset. Its stories
            are not touched.
          </p>
        </Modal>
      )}
    </section>
  );
}

// ---- one preset ------------------------------------------------------------------

function numberText(v: number | null): string {
  return v === null ? "" : String(v);
}

function PresetForm({
  id,
  start,
  note,
  onClose,
  onSaved,
}: {
  /** null makes a new one. */
  id: string | null;
  start: PresetInput;
  note?: string;
  onClose: () => void;
  onSaved: (next: Awaited<ReturnType<typeof api.state>>) => void;
}) {
  const [p, setP] = useState<PresetInput>(start);
  // Numbers are kept as typed until saved, so "0." can be typed on the way to "0.7".
  const [numbers, setNumbers] = useState<Record<keyof Sampling, string>>(
    () => ({
      temperature: numberText(start.sampling.temperature),
      topP: numberText(start.sampling.topP),
      topK: numberText(start.sampling.topK),
      minP: numberText(start.sampling.minP),
      repeatPenalty: numberText(start.sampling.repeatPenalty),
    }),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<PresetInput>): void =>
    setP((was) => ({ ...was, ...change }));
  const told = presetText(p);
  const toldPeople = presetPeople(p).join("\n");
  const toldLast = presetReminder(p);

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const sampling = Object.fromEntries(
      Object.entries(numbers).map(([k, v]) => [
        k,
        v.trim() === "" ? null : Number(v.replace(",", ".")),
      ]),
    ) as unknown as Sampling;
    try {
      const input = { ...p, sampling };
      onSaved(
        id === null
          ? await api.createPreset(input)
          : await api.updatePreset(id, input),
      );
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      wide
      title={id === null ? "New preset" : "Edit preset"}
      onClose={onClose}
      footer={
        <>
          <Button
            look="primary"
            type="submit"
            form="preset-form"
            disabled={busy || !p.name.trim()}
          >
            Save preset
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form id="preset-form" className="form" onSubmit={(e) => void save(e)}>
        {note && <Notice kind="info">{note}</Notice>}
        <Field label="Name">
          <input
            type="text"
            value={p.name}
            onChange={(e) => set({ name: e.target.value })}
            maxLength={PRESET_LIMITS.name}
            required
          />
        </Field>
        <Field
          label="What it is for"
          hint="For you, when choosing. The narrator never reads this line."
        >
          <input
            type="text"
            value={p.about}
            onChange={(e) => set({ about: e.target.value })}
            maxLength={PRESET_LIMITS.about}
          />
        </Field>
        <div className="card form" data-panel={p.panel}>
          {p.panel === "standard" ? (
            <>
              <p className="muted">
                This preset uses the standard panel: the switches below. You can
                take the panel out and work directly on what is sent. Everything
                that is switched on now becomes an entry you can change, so the
                narrator is told the same as before.
              </p>
              <div className="row">
                <Button onClick={() => setP((was) => withoutPanel(was))}>
                  Take the panel out
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="muted">
                The panel is out. The entries below, in their order, are
                everything this preset sends. Putting the standard panel back
                keeps your entries as patches beside the switches, with every
                switch off.
              </p>
              <div className="row">
                <Button onClick={() => set({ panel: "standard" })}>
                  Put the standard panel back
                </Button>
              </div>
            </>
          )}
        </div>
        <PanelList p={p} change={setP} />

        <h4>Numbers for other AIs</h4>
        <p className="muted">
          Sent only to an AI that is not Claude, such as a local model. Claude's
          newer models refuse a request that carries them, so a Claude
          connection is never sent them. Empty leaves a number to the AI.
        </p>
        <div className="row">
          {(Object.keys(SAMPLING_LIMITS) as (keyof Sampling)[]).map((key) => (
            <Field
              key={key}
              label={SAMPLING_LIMITS[key].label}
              hint={SAMPLING_LIMITS[key].hint}
            >
              <input
                type="text"
                inputMode="decimal"
                value={numbers[key]}
                placeholder="The AI's own"
                onChange={(e) =>
                  setNumbers((was) => ({ ...was, [key]: e.target.value }))
                }
              />
            </Field>
          ))}
        </div>

        <h4>What the narrator is told</h4>
        {told ? (
          <pre className="preset-told">{told}</pre>
        ) : (
          <p className="muted">
            Nothing yet. The narrator writes as it does with no preset.
          </p>
        )}
        {toldPeople && (
          <>
            <h4>With the rules for the people here</h4>
            <pre className="preset-told" data-told-people>
              {toldPeople}
            </pre>
          </>
        )}
        {toldLast && (
          <>
            <h4>And last, right before each reply</h4>
            <pre className="preset-told" data-told-last>
              {toldLast}
            </pre>
          </>
        )}
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}

// ---- from a SillyTavern preset ------------------------------------------------------

const VERDICT_WORD = {
  keep: "Fits",
  covered: "Already done here",
  clash: "Would clash",
} as const;

function StImport({
  read,
  name: startName,
  onClose,
  onMade,
}: {
  read: StRead;
  name: string;
  onClose: () => void;
  onMade: (preset: PresetInput, note: string) => void;
}) {
  const [name, setName] = useState(startName);
  const [keep, setKeep] = useState<Set<string>>(
    () =>
      new Set(read.blocks.filter((b) => b.verdict === "keep").map((b) => b.id)),
  );
  const [shown, setShown] = useState<string | null>(null);

  function toggle(id: string, on: boolean): void {
    setKeep((was) => {
      const next = new Set(was);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function make(panel: "standard" | "direct"): void {
    const { preset, cut, dropped } = presetFromSt(read, [...keep], name, panel);
    const made = preset.patches.length;
    const note = [
      made > 0
        ? `Each block you kept is under "${panel === "direct" ? "What this preset sends" : "Patches of your own"}", ${made} in all, as it was written. A patch works better in plain sentences that say what you want to see, so reword them when you can.`
        : "Nothing was ticked, so no patch came over.",
      cut > 0
        ? `${cut} ${cut === 1 ? "was" : "were"} too long, and the end was left off.`
        : "",
      dropped > 0
        ? `${dropped} did not fit: a preset holds ${PRESET_LIMITS.patches} patches.`
        : "",
      preset.switches.length > 0
        ? `${preset.switches.length} of the switches are on because the file's words ask for what they do. Where a switch and a patch say the same thing, keep one.`
        : "",
    ]
      .filter(Boolean)
      .join(" ");
    onMade(preset, note);
  }

  return (
    <Modal
      wide
      title="Bring over a SillyTavern preset"
      onClose={onClose}
      footer={
        <>
          <Button
            look="primary"
            onClick={() => make("standard")}
            disabled={!name.trim()}
          >
            Make a preset from what is ticked
          </Button>
          <Button
            onClick={() => make("direct")}
            disabled={!name.trim()}
            title="Nothing but the ticked blocks is sent, and no switch is flipped."
          >
            Make it without the panel
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="form" data-st-import>
        <p>
          A SillyTavern preset also gives the AI its job and decides where
          everything sits in the prompt. Here those are fixed, because memory,
          secrets and the two heads rest on them. What can come over is how it
          wants the story written. Below is every block that is switched on in
          the file, with a guess at whether it fits. The guesses come from each
          block's own words and can be wrong: tick what you want. Each block you
          keep becomes a patch of its own in the new preset.
        </p>
        <Field label="Name for the new preset">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={PRESET_LIMITS.name}
          />
        </Field>
        {read.blocks.length === 0 && (
          <Notice kind="info">Nothing in this file is switched on.</Notice>
        )}
        <div className="card-list">
          {read.blocks.map((b) => (
            <div className="card" key={b.id} data-st-block={b.verdict}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={keep.has(b.id)}
                  onChange={(e) => toggle(b.id, e.target.checked)}
                />
                <span>
                  {b.name}{" "}
                  <span className="badge">{VERDICT_WORD[b.verdict]}</span>
                  <span className="field-hint" style={{ display: "block" }}>
                    {b.why}
                  </span>
                </span>
              </label>
              <Button
                small
                look="quiet"
                onClick={() => setShown(shown === b.id ? null : b.id)}
              >
                {shown === b.id ? "Hide its words" : "Read its words"}
              </Button>
              {shown === b.id && <pre className="preset-told">{b.text}</pre>}
            </div>
          ))}
        </div>
        <p className="muted">
          {read.off > 0 &&
            `${read.off} more ${read.off === 1 ? "block is" : "blocks are"} in the file but switched off, and left where they are. `}
          {hasSampling(read.sampling)
            ? "The file's temperature and the numbers like it come over too, for AIs that take them."
            : "The file sets no numbers such as temperature that would come over."}
        </p>
        {read.left.length > 0 && (
          <div data-st-left>
            <p className="muted">What else the file holds, and stays behind:</p>
            <ul className="muted">
              {read.left.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
