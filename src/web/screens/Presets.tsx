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
  presetReminder,
  presetText,
  presetToFile,
  SAMPLING_LIMITS,
  SWITCH_GROUPS,
  SWITCHES,
  withoutPanel,
  type Patch,
  type Preset,
  type PresetInput,
  type Sampling,
} from "../../shared/presets.ts";
import {
  clashOf,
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

function summary(p: Preset): string {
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
                <div className="conn-detail">{p.about || summary(p)}</div>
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
  const flip = (id: string, on: boolean): void =>
    setP((was) => ({
      ...was,
      switches: on
        ? [...was.switches, id]
        : was.switches.filter((x) => x !== id),
    }));
  const setOwn = (id: string, words: string | undefined): void =>
    setP((was) => {
      const own = { ...was.own };
      if (words === undefined) delete own[id];
      else own[id] = words;
      // Writing your own wording for a switch switches it on: that is what it is for.
      return {
        ...was,
        own,
        switches:
          words !== undefined && !was.switches.includes(id)
            ? [...was.switches, id]
            : was.switches,
      };
    });
  const setPatch = (id: string, change: Partial<Patch>): void =>
    setP((was) => ({
      ...was,
      patches: was.patches.map((x) => (x.id === id ? { ...x, ...change } : x)),
    }));
  const addPatch = (): void =>
    setP((was) => {
      let n = was.patches.length + 1;
      while (was.patches.some((x) => x.id === `patch${n}`)) n++;
      return {
        ...was,
        patches: [
          ...was.patches,
          { id: `patch${n}`, name: "", text: "", on: true, where: "style" },
        ],
      };
    });
  const move = (at: number, by: number): void =>
    setP((was) => {
      const patches = [...was.patches];
      const to = at + by;
      if (to < 0 || to >= patches.length) return was;
      [patches[at], patches[to]] = [patches[to]!, patches[at]!];
      return { ...was, patches };
    });
  const told = presetText(p);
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
        {p.panel === "standard" && (
          <>
            <div className="row">
              <Field label="Who is the player's character">
                <select
                  value={p.pov}
                  onChange={(e) =>
                    set({ pov: e.target.value as PresetInput["pov"] })
                  }
                >
                  <option value="">"You" (as usual)</option>
                  <option value="third">By name: he, she, they</option>
                </select>
              </Field>
              <Field label="Tense">
                <select
                  value={p.tense}
                  onChange={(e) =>
                    set({ tense: e.target.value as PresetInput["tense"] })
                  }
                >
                  <option value="">Present (as usual)</option>
                  <option value="past">Past</option>
                </select>
              </Field>
              <Field label="How much people talk">
                <select
                  value={p.speech}
                  onChange={(e) =>
                    set({ speech: e.target.value as PresetInput["speech"] })
                  }
                >
                  <option value="">As the moment asks</option>
                  <option value="much">A lot</option>
                  <option value="little">Little</option>
                </select>
              </Field>
            </div>
            {SWITCH_GROUPS.map((group) => (
              <fieldset className="preset-group" key={group}>
                <legend>{group}</legend>
                {SWITCHES.filter((sw) => sw.group === group).map((sw) => (
                  <div
                    className="preset-switch"
                    key={sw.id}
                    data-switch={sw.id}
                  >
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={p.switches.includes(sw.id)}
                        onChange={(e) => flip(sw.id, e.target.checked)}
                      />
                      <span>
                        {sw.label}{" "}
                        {p.own[sw.id] !== undefined && (
                          <span className="badge">Your wording</span>
                        )}
                        <span
                          className="field-hint"
                          style={{ display: "block" }}
                        >
                          {sw.hint}
                        </span>
                      </span>
                    </label>
                    {p.own[sw.id] === undefined ? (
                      <Button
                        small
                        look="quiet"
                        onClick={() => setOwn(sw.id, sw.tells)}
                      >
                        Use my own wording
                      </Button>
                    ) : (
                      <>
                        <textarea
                          aria-label={`My wording for: ${sw.label}`}
                          value={p.own[sw.id]}
                          onChange={(e) => setOwn(sw.id, e.target.value)}
                          rows={3}
                          maxLength={PRESET_LIMITS.own}
                        />
                        <Warning text={p.own[sw.id] ?? ""} />
                        <Button
                          small
                          look="quiet"
                          onClick={() => setOwn(sw.id, undefined)}
                        >
                          Back to the standard wording
                        </Button>
                      </>
                    )}
                  </div>
                ))}
              </fieldset>
            ))}
          </>
        )}
        {p.panel === "direct" && <PromptMap />}
        <fieldset className="preset-group" data-patches>
          <legend>
            {p.panel === "direct"
              ? "What this preset sends"
              : "Patches of your own"}
          </legend>
          <p className="muted">
            {p.panel === "direct"
              ? "Each entry is read by the narrator as you wrote it, in this order, while it is switched on."
              : "For anything no switch covers. Each is read by the narrator as you wrote it, while it is switched on."}
          </p>
          {p.patches.map((patch, at) => (
            <div className="card form" key={patch.id} data-patch={patch.name}>
              <div className="row">
                <Field label="Patch name">
                  <input
                    type="text"
                    value={patch.name}
                    onChange={(e) =>
                      setPatch(patch.id, { name: e.target.value })
                    }
                    maxLength={PRESET_LIMITS.name}
                  />
                </Field>
                <Field label="Where the narrator reads it">
                  <select
                    value={patch.where}
                    onChange={(e) =>
                      setPatch(patch.id, {
                        where: e.target.value as Patch["where"],
                      })
                    }
                  >
                    <option value="style">
                      With the lasting notes on how to write
                    </option>
                    <option value="people">
                      With the rules for the people here
                    </option>
                    <option value="last">Last, right before each reply</option>
                  </select>
                </Field>
              </div>
              <Field label="What it says">
                <textarea
                  value={patch.text}
                  onChange={(e) => setPatch(patch.id, { text: e.target.value })}
                  rows={4}
                  maxLength={PRESET_LIMITS.patch}
                />
              </Field>
              <Warning text={patch.text} />
              <div className="row">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={patch.on}
                    onChange={(e) =>
                      setPatch(patch.id, { on: e.target.checked })
                    }
                  />
                  <span>Switched on</span>
                </label>
                <Button
                  small
                  look="quiet"
                  disabled={at === 0}
                  onClick={() => move(at, -1)}
                >
                  Move up
                </Button>
                <Button
                  small
                  look="quiet"
                  disabled={at === p.patches.length - 1}
                  onClick={() => move(at, 1)}
                >
                  Move down
                </Button>
                <Button
                  small
                  look="quiet"
                  onClick={() =>
                    setP((was) => ({
                      ...was,
                      patches: was.patches.filter((x) => x.id !== patch.id),
                    }))
                  }
                >
                  Remove this patch
                </Button>
              </div>
            </div>
          ))}
          {p.patches.length < PRESET_LIMITS.patches && (
            <div className="row">
              <Button onClick={addPatch}>
                {p.panel === "direct" ? "Add an entry" : "Add a patch"}
              </Button>
            </div>
          )}
        </fieldset>
        {p.panel === "standard" && (
          <>
            <Field
              label="The prose, in your own words"
              hint="Say what you want to see. A list of things to avoid tends to bring the next thing like them."
            >
              <textarea
                value={p.prose}
                onChange={(e) => set({ prose: e.target.value })}
                rows={7}
                maxLength={PRESET_LIMITS.prose}
              />
            </Field>
            <Field
              label="Sex and violence, in your own words"
              hint="How openly each is written. Empty leaves it to the world and the moment."
            >
              <textarea
                value={p.tone}
                onChange={(e) => set({ tone: e.target.value })}
                rows={3}
                maxLength={PRESET_LIMITS.tone}
              />
            </Field>
          </>
        )}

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

/**
 * Where a preset's entries land among everything the narrator is sent. The
 * app's own parts are named and never shown: some of them hold what is sealed.
 */
function PromptMap() {
  const rows: [string, string, boolean][] = [
    [
      "The narrator's rules",
      "The same for every world. Not part of a preset.",
      false,
    ],
    ["The world", "What this world is, and its places.", false],
    [
      "Your entries set to go with the lasting notes",
      "Sent with the world, and re-read at the cheaper price.",
      true,
    ],
    [
      'The world\'s own "How it should be written" box',
      "Wins where it differs from your entries.",
      false,
    ],
    ["The cast, everyone else in the world, and the story so far", "", false],
    [
      "What Cerberus adds for this reply",
      "Memory, where people stand, what a head has chosen. Some of it is sealed: it is sent, and its text is shown nowhere.",
      false,
    ],
    [
      "The conditions of the people here, and your entries set to go with them",
      "Read in one place. A person's own condition wins where the two differ.",
      true,
    ],
    [
      "Your entries set to be read last",
      "In the line for this one reply.",
      true,
    ],
    ["Reply length, and your private note", "", false],
  ];
  return (
    <ol className="preset-map" data-prompt-map>
      {rows.map(([name, note, yours]) => (
        <li key={name} className={yours ? "preset-map-yours" : undefined}>
          {name}
          {note && <span className="field-hint"> {note}</span>}
        </li>
      ))}
    </ol>
  );
}

/** A plain word of caution under text that looks like it would pull against the app. It stops nothing. */
function Warning({ text }: { text: string }) {
  const why = clashOf(text);
  if (!why) return null;
  return (
    <Notice kind="info">
      This may pull against Cerberus. {why} You can still use it.
    </Notice>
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
