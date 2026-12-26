// The forms used on more than one screen: an AI connection, and a person.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Arc, Cover } from "../shared/rules.ts";
import type {
  AppState,
  ConnectionInfo,
  ConnectionInput,
  ConnectionKind,
  ConnectionTestResult,
  Failure,
  Person,
  PersonInput,
} from "../shared/types.ts";
import { api, messageOf } from "./api.ts";
import { seconds } from "./lib.ts";
import { PortraitMaker } from "./pictures/PortraitMaker.tsx";
import { Face, shrinkPicture } from "./pictures.tsx";
import { PersonVoiceField } from "./voice/VoicePicker.tsx";
import { PersonWays } from "./fresh/PersonWays.tsx";
import { PhasesEditor } from "./play/Phases.tsx";
import { CoversEditor } from "./play/Covers.tsx";
import { Button, Field, Modal, Notice, Spinner } from "./ui.tsx";

// ---- why something failed ---------------------------------------------------------

/** A failure in plain words, with what to try and the technical message folded away. */
export function FailureView({ failure }: { failure: Failure }) {
  return (
    <div className="failure">
      <div>
        <strong>{failure.title}</strong>
        {failure.detail && <p>{failure.detail}</p>}
      </div>
      {failure.tryThis.length > 0 && (
        <ul>
          {failure.tryThis.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {failure.raw && (
        <details>
          <summary>Technical details</summary>
          <pre>{failure.raw}</pre>
        </details>
      )}
    </div>
  );
}

// ---- an AI connection ---------------------------------------------------------------

export type ConnectionPreset = Partial<ConnectionInput>;

export const PRESETS: { id: string; title: string; blurb: string; preset: ConnectionPreset }[] = [
  {
    id: "proxy",
    title: "Claude through a proxy",
    blurb: "A proxy running on this PC that speaks Claude's format.",
    preset: { kind: "anthropic", name: "My proxy", baseUrl: "http://localhost:42068", refusalFallback: false },
  },
  {
    id: "key",
    title: "Claude with an API key",
    blurb: "Straight to Anthropic, billed to your own key.",
    preset: { kind: "anthropic", name: "Claude", baseUrl: "", refusalFallback: true },
  },
  {
    id: "other",
    title: "A local or other AI",
    blurb: "Ollama, LM Studio, KoboldCpp, or any OpenAI-style service.",
    preset: { kind: "openai", name: "Local model", baseUrl: "http://localhost:11434" },
  },
  {
    id: "standin",
    title: "The stand-in",
    blurb: "A script with no AI behind it. Free, for trying the screens.",
    preset: { kind: "standin", name: "Stand-in" },
  },
];

const KIND_LABEL: Record<ConnectionKind, string> = {
  anthropic: "Claude",
  openai: "Another AI (OpenAI-style)",
  standin: "Stand-in (no AI)",
};

export function kindLabel(kind: ConnectionKind): string {
  return KIND_LABEL[kind];
}

export function ConnectionForm({
  existing,
  preset,
  onSaved,
  onClose,
}: {
  existing?: ConnectionInfo;
  preset?: ConnectionPreset;
  onSaved: (app: AppState) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<ConnectionKind>(existing?.kind ?? preset?.kind ?? "anthropic");
  const [name, setName] = useState(existing?.name ?? preset?.name ?? "");
  const [baseUrl, setBaseUrl] = useState(existing?.baseUrl ?? preset?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState("");
  const [defaultModel, setDefaultModel] = useState(existing?.defaultModel ?? preset?.defaultModel ?? "");
  const [refusalFallback, setRefusalFallback] = useState(existing?.refusalFallback ?? preset?.refusalFallback ?? false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<ConnectionTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const official = kind === "anthropic" && baseUrl.trim() === "";
  const input = (): ConnectionInput => ({
    name: name.trim() || KIND_LABEL[kind],
    kind,
    baseUrl: kind === "standin" ? "" : baseUrl.trim(),
    apiKey: kind === "standin" ? "" : apiKey,
    defaultModel: defaultModel.trim(),
    // Only Anthropic's own service understands this; a proxy may reject it.
    refusalFallback: official && refusalFallback,
  });

  async function runTest(): Promise<void> {
    setTesting(true);
    setTest(null);
    setError(null);
    try {
      setTest(await api.testConnection({ ...input(), id: existing?.id }));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setTesting(false);
    }
  }

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const app = existing ? await api.updateConnection(existing.id, input()) : await api.createConnection(input());
      onSaved(app);
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }

  return (
    <Modal
      title={existing ? `Change ${existing.name}` : "Connect an AI"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => void runTest()} disabled={testing || saving}>
            {testing ? "Testing…" : "Test it"}
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="connection-form" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <form id="connection-form" className="form" onSubmit={(e) => void save(e)}>
        <div className="form-two">
          <Field label="What kind of AI">
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as ConnectionKind);
                setTest(null);
              }}
            >
              <option value="anthropic">{KIND_LABEL.anthropic}</option>
              <option value="openai">{KIND_LABEL.openai}</option>
              <option value="standin">{KIND_LABEL.standin}</option>
            </select>
          </Field>
          <Field label="Name" hint="Only for you, to tell connections apart.">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
        </div>

        {kind === "standin" ? (
          <Notice kind="info">
            The stand-in writes the same few scripted lines every time and says so in every reply. It costs nothing and
            needs no AI, which makes it useful for trying the screens and nothing else.
          </Notice>
        ) : (
          <>
            <Field
              label="Address"
              hint={
                kind === "anthropic"
                  ? "Leave empty for Anthropic's own service. For a proxy on this PC, its address and port, such as http://localhost:42068."
                  : "Where the AI answers. Ollama is usually http://localhost:11434 and LM Studio http://localhost:1234."
              }
            >
              <input
                type="text"
                inputMode="url"
                value={baseUrl}
                onChange={(e) => {
                  setBaseUrl(e.target.value);
                  setTest(null);
                }}
                placeholder={kind === "anthropic" ? "Anthropic's own service" : "http://localhost:11434"}
                spellCheck={false}
                autoComplete="off"
              />
            </Field>
            <Field
              label="Key"
              hint={
                existing?.hasKey
                  ? `A key is saved (${existing.keyHint}). Leave this empty to keep it.`
                  : official
                    ? "Your Anthropic API key. It is saved on this PC only and sent nowhere except Anthropic."
                    : "Most proxies and local models need no key. It is saved on this PC only."
              }
            >
              <input
                type="password"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setTest(null);
                }}
                placeholder={existing?.hasKey ? existing.keyHint : official ? "sk-ant-…" : "None needed"}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Field
              label="Model"
              hint={
                kind === "anthropic"
                  ? "Leave empty for Claude Opus 5.6. Each job can pick its own model in Settings."
                  : "The model's name exactly as the service lists it."
              }
            >
              <input
                type="text"
                value={defaultModel}
                onChange={(e) => {
                  setDefaultModel(e.target.value);
                  setTest(null);
                }}
                placeholder={kind === "anthropic" ? "claude-opus-5-6" : "For example llama3.3"}
                spellCheck={false}
                autoComplete="off"
              />
            </Field>
            {official && (
              <>
                <label className="check">
                  <input type="checkbox" checked={refusalFallback} onChange={(e) => setRefusalFallback(e.target.checked)} />
                  <span>
                    If Claude declines to write a reply, let Anthropic try it once more on a fallback model
                    <span className="field-hint" style={{ display: "block" }}>
                      Happens inside the same request. A reply written this way is marked with the model that wrote it.
                    </span>
                  </span>
                </label>
                <p className="fine">
                  Claude Opus 5.6 only works on Anthropic accounts that keep data for 30 days. If your account is set to
                  keep nothing, choose claude-opus-5-5 as the model.
                </p>
              </>
            )}
          </>
        )}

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
      </form>
    </Modal>
  );
}

// ---- a person -------------------------------------------------------------------------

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
  existing,
  preset,
  presetPicture,
  said,
  classPart,
  onSaved,
  onClose,
  onDelete,
}: {
  worldId: string;
  existing?: Person;
  /** In a world played by the rule book: their class and level, and the way to their sheet. Shown under their name. */
  classPart?: ReactNode;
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
  const [picture, setPicture] = useState<{ file: Blob; shown: string } | "none" | null>(() => (presetPicture ? { file: presetPicture, shown: URL.createObjectURL(presetPicture) } : null));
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

  return (
    <Modal
      wide
      title={existing ? existing.name : "A new person"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="person-form" disabled={saving || !p.name.trim()}>
            {saving ? "Saving…" : "Save"}
          </Button>
          {existing && onDelete && <Button onClick={onDelete}>Delete this person</Button>}
        </>
      }
    >
      <form id="person-form" className="form" onSubmit={(e) => void save(e)}>
        {said && said.length > 0 && (
          <Notice kind="info">
            <div data-card-said>
              {said.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </Notice>
        )}
        <div className="field picture-field" role="group" aria-label="Picture">
          <span className="field-label">Picture</span>
          <div className="picture-row">
            <Face
              worldId={worldId}
              person={existing}
              name={p.name || "?"}
              src={picture === null ? undefined : picture === "none" ? null : picture.shown}
            />
            <div className="picture-words">
              <div className="row">
                <Button onClick={() => chooser.current?.click()} disabled={reading}>
                  {reading ? "Reading the file…" : hasPicture ? "Choose another picture" : "Choose a picture"}
                </Button>
                {hasPicture && <Button onClick={() => setPicture("none")}>Take the picture away</Button>}
              </div>
              <span className="field-hint">Shown beside what they say in a story. It is saved with the rest when you press Save.</span>
            </div>
          </div>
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
        <div className="form-two">
          <Field label="Name">
            <input type="text" value={p.name} onChange={(e) => set("name", e.target.value)} maxLength={80} required autoFocus={!existing} />
          </Field>
          <Field label="Who are they in the world">
            <select value={p.role} onChange={(e) => set("role", e.target.value as PersonInput["role"])}>
              <option value="cast">Someone the narrator plays</option>
              <option value="player">A character you can play</option>
            </select>
          </Field>
        </div>
        {classPart}
        <Field label="In one line" hint="Shown in lists, and all the narrator knows about them until they join a story.">
          <input type="text" value={p.summary} onChange={(e) => set("summary", e.target.value)} maxLength={300} />
        </Field>
        <div className="form-two">
          <Field label="How they look">
            <textarea value={p.look} onChange={(e) => set("look", e.target.value)} rows={3} />
          </Field>
          <Field label="How they talk">
            <textarea value={p.voice} onChange={(e) => set("voice", e.target.value)} rows={3} />
          </Field>
        </div>
        <Field label="A few lines in their voice" hint="For the sound of them only. The narrator is told not to reuse these word for word.">
          <textarea value={p.sampleLines} onChange={(e) => set("sampleLines", e.target.value)} rows={3} />
        </Field>
        {existing && <PersonVoiceField worldId={worldId} personId={existing.id} />}
        <div className="form-two">
          <Field label="What they want">
            <textarea value={p.want} onChange={(e) => set("want", e.target.value)} rows={2} />
          </Field>
          <Field label="What they will not do">
            <textarea value={p.refuses} onChange={(e) => set("refuses", e.target.value)} rows={2} />
          </Field>
        </div>
        <Field label="Anything else the narrator should know">
          <textarea value={p.notes} onChange={(e) => set("notes", e.target.value)} rows={3} />
        </Field>
        <Field label="Your own notes" hint="Never sent to any AI.">
          <textarea value={p.privateNotes} onChange={(e) => set("privateNotes", e.target.value)} rows={2} />
        </Field>
        {existing && existing.role === "cast" && <PersonWays worldId={worldId} personId={existing.id} />}
        {existing && existing.role === "cast" && (
          <div className="field">
            <span className="field-label">Phases</span>
            <div className="row">
              <span className="muted">
                {arc
                  ? `${arc.phases.length} phases. Now in "${arc.phases[arc.current]?.name ?? ""}".`
                  : "None. They stay who this page says they are for the whole story."}
              </span>
              <Button onClick={() => setWritingPhases(true)}>
                {arc ? "Edit phases" : "Write phases"}
              </Button>
            </div>
          </div>
        )}
        {existing && existing.role === "cast" && (
          <div className="field">
            <span className="field-label">What they hide</span>
            <div className="row">
              <span className="muted">
                {covers.length > 0
                  ? `${covers.length === 1 ? "One thing" : `${covers.length} things`}, each with the answer they give instead.`
                  : "Nothing. They answer everything as this page says."}
              </span>
              <Button onClick={() => setWritingCovers(true)}>
                {covers.length > 0 ? "Edit what they hide" : "Give them something to hide"}
              </Button>
            </div>
          </div>
        )}
        {error && <Notice>{error}</Notice>}
      </form>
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
