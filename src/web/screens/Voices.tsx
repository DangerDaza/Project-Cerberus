// The part of Settings about reading a story aloud: the voice services, the
// switch, the Narrator's voice and how fast it is read.

import { useState, type FormEvent } from "react";
import {
  AUTO_LIMITS,
  DEFAULT_VOICE_MODEL,
  VOICE_KINDS,
  VOICE_KIND_LABEL,
  VOICE_SPEEDS,
  type VoiceKind,
  type VoiceServiceInfo,
  type VoiceServiceInput,
  type VoiceTestResult,
  type VoicesView,
} from "../../shared/voice.ts";
import { messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { seconds } from "../lib.ts";
import { Button, Field, Modal, Notice, Spinner } from "../ui.tsx";
import { voiceApi } from "../voice/api.ts";
import { limitInWords } from "../voice/byItself.ts";
import { ReadingNotice } from "../voice/Listen.tsx";
import { setVoices, useVoices } from "../voice/store.ts";
import { VoicePicker } from "../voice/VoicePicker.tsx";
import { CustomVoices } from "./CustomVoices.tsx";
import { OwnVoice } from "./OwnVoice.tsx";

/** What a test found, in a sentence. */
function testWords(test: VoiceTestResult): string {
  if (!test.ok) return test.error;
  const took = `It answered in ${seconds(test.ms)}`;
  if (test.voices === 0) return `${took}. It keeps no list of voices, so a voice is typed by its name.`;
  return `${took} and offers ${test.voices} ${test.voices === 1 ? "voice" : "voices"}.`;
}

export function VoicesSection() {
  const { app } = useApp();
  const voices = useVoices();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<VoiceServiceInfo | null>(null);
  const [removing, setRemoving] = useState<VoiceServiceInfo | null>(null);
  // The Google voice service whose custom voices are being looked at.
  const [custom, setCustom] = useState<VoiceServiceInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  // True on a phone or any other device than the PC Cerberus runs on.
  const away = app.door === "outside";

  if (!voices) return <div className="card">{error ? <Notice>{error}</Notice> : <Spinner label="Looking" />}</div>;

  const { job, services } = voices;
  // Cerberus's own voice has a card of its own; the cards below are the services someone set up.
  const own = services.find((s) => s.kind === "builtin");
  const others = services.filter((s) => s.kind !== "builtin");
  const save = (change: Parameters<typeof voiceApi.setJob>[0]): void => {
    setError(null);
    setVoices({ ...voices, job: { ...job, ...change } });
    voiceApi
      .setJob(change)
      .then(setVoices)
      .catch((err: unknown) => {
        setError(messageOf(err));
        setVoices(voices);
      });
  };

  return (
    <div className="voices" data-voices={job.enabled ? (voices.ready ? "ready" : "waiting") : "off"}>
      <p className="muted">
        Cerberus can read a story aloud. Every line of a reply has a play button at its corner. Press it and the reply is read from that line to its end: each person in
        their own voice, and everything else in the Narrator's. Press stop, or play on another line, whenever you like.
      </p>
      <p className="muted">
        Only the words a reply shows are ever sent to a voice service, and only when you press play, unless you switch on reading new replies by themselves, below. Your private notes, the
        prompts and anything sealed are never read. A voice service that charges, charges for what it reads. Cerberus's own voice charges nothing and sends nothing anywhere.
      </p>

      <div className="section-head">
        <h4>A voice that needs no key</h4>
      </div>
      <OwnVoice own={voices.builtin} away={away} narrates={own !== undefined && job.narrator?.service === own.id} />

      <div className="section-head">
        <h4>Voice services</h4>
        {!away && <Button onClick={() => setAdding(true)}>Add a voice service</Button>}
      </div>
      {away && <p className="muted">Voice services are added, changed and tried at the PC Cerberus runs on. Their keys stay there.</p>}
      {others.length === 0 ? (
        <p className="muted">None yet. {away ? "" : own ? "Add one to hear other voices." : "Add one, or download Cerberus's own voice above, to give the Narrator a voice."}</p>
      ) : (
        <div className="card-list">
          {others.map((s) => (
            <ServiceCard key={s.id} service={s} away={away} narrates={job.narrator?.service === s.id} onEdit={() => setEditing(s)} onRemove={() => setRemoving(s)} onCustom={() => setCustom(s)} />
          ))}
        </div>
      )}

      <div className="form">
        <label className="check">
          <input type="checkbox" checked={job.enabled} onChange={(e) => save({ enabled: e.target.checked })} />
          <span>
            Read stories aloud
            <span className="field-hint" style={{ display: "block" }}>
              Switched off, the play buttons in a story only say how to set this up, and nothing is ever sent to a voice service.
            </span>
          </span>
        </label>

        {services.length > 0 && (
          <div className="field" role="group" aria-label="The Narrator's voice">
            <span className="field-label">The Narrator's voice</span>
            <VoicePicker services={services} pick={job.narrator} none="No voice yet" speed={job.speed} onPick={(pick) => save({ narrator: pick })} />
            <span className="field-hint">Reads narration, and the lines of anyone who has no voice of their own. A person's own voice is picked on their page in the world.</span>
          </div>
        )}

        <Field label="How fast" hint="The sound is slowed or hurried on this screen, so it costs the same at any speed.">
          <select value={job.speed} onChange={(e) => save({ speed: Number(e.target.value) })}>
            {[...new Set([...VOICE_SPEEDS, job.speed])]
              .sort((a, b) => a - b)
              .map((speed) => (
                <option key={speed} value={speed}>
                  {speed === 1 ? "As the voice was made" : speed < 1 ? `Slower, ${speed} times` : `Faster, ${speed} times`}
                </option>
              ))}
          </select>
        </Field>

        <label className="check">
          <input type="checkbox" checked={job.auto} onChange={(e) => save({ auto: e.target.checked })} />
          <span>
            Read new replies by themselves
            <span className="field-hint" style={{ display: "block" }}>
              A reply is read as soon as it is written, on the screen that asked for it and on no other. One you stopped is not read. Switched on, a reply's words go to the voice service
              without a press.
            </span>
          </span>
        </label>

        {job.auto && (
          <Field
            label="By itself, read at most"
            hint="In one visit, which lasts until this page is closed or loaded again. A reply is read whole or not at all. The play button is never held to this. A voice service that charges, charges by the letter."
          >
            <select value={job.autoLimit} onChange={(e) => save({ autoLimit: Number(e.target.value) })}>
              {AUTO_LIMITS.map((limit) => (
                <option key={limit} value={limit}>
                  {limitInWords(limit)}
                </option>
              ))}
            </select>
          </Field>
        )}

        <label className="check">
          <input type="checkbox" checked={job.readOn} onChange={(e) => save({ readOn: e.target.checked })} />
          <span>
            Read on into the next reply
            <span className="field-hint" style={{ display: "block" }}>
              The play button goes on past the end of a reply, through the replies after it, until the story's newest words or until you press stop. What you typed yourself is passed over.
            </span>
          </span>
        </label>

        <p role="status" data-voices-state={job.enabled ? (voices.ready ? "ready" : "waiting") : "off"}>
          <b>{job.enabled ? (voices.ready ? "On." : "On, but not ready.") : "Off."}</b>{" "}
          <span className="muted">
            {job.enabled
              ? voices.ready
                ? `A play button is at the corner of every line of a reply.${job.auto ? " New replies are read by themselves." : ""}`
                : voices.missing
              : "Nothing is read and nothing is sent."}
          </span>
        </p>
        <ReadingNotice />
        {error && <Notice>{error}</Notice>}
        <p className="fine">Changes are saved as you make them.</p>
      </div>

      {adding && (
        <ServiceForm
          onClose={() => setAdding(false)}
          onSaved={(next) => {
            setVoices(next);
            setAdding(false);
          }}
        />
      )}
      {editing && (
        <ServiceForm
          existing={editing}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setVoices(next);
            setEditing(null);
          }}
        />
      )}
      {custom && <CustomVoices service={custom} narrator={job.narrator} speed={job.speed} onClose={() => setCustom(null)} />}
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
                  voiceApi
                    .deleteService(id)
                    .then(setVoices)
                    .catch((err: unknown) => setError(messageOf(err)));
                }}
              >
                Delete the voice service
              </Button>
            </>
          }
        >
          <p>
            The voice service and its saved key are removed from this PC. Anyone whose voice was on it is read in the Narrator's voice from now on.
            {job.narrator?.service === removing.id && " The Narrator will have no voice until you pick another."}
          </p>
        </Modal>
      )}
    </div>
  );
}

function ServiceCard({
  service: s,
  narrates,
  away,
  onEdit,
  onRemove,
  onCustom,
}: {
  service: VoiceServiceInfo;
  narrates: boolean;
  /** True on another device than the PC: the service is shown, and that is all. */
  away: boolean;
  onEdit: () => void;
  onRemove: () => void;
  /** Opens the voices the person made themselves. Only Google's voice service keeps any. */
  onCustom: () => void;
}) {
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<VoiceTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(): Promise<void> {
    setTesting(true);
    setTest(null);
    setError(null);
    try {
      setTest(await voiceApi.testService({ id: s.id, name: s.name, kind: s.kind, baseUrl: s.baseUrl, apiKey: "", model: s.model }));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setTesting(false);
    }
  }

  const where = s.kind === "pretend" ? "No service behind it" : away ? "Set up on the PC" : s.baseUrl || "The service's own address";
  return (
    <div className="card" data-voice-service={s.name}>
      <div className="conn">
        <div className="conn-main">
          <div className="conn-name">
            {s.name}
            <span className="badge">{VOICE_KIND_LABEL[s.kind]}</span>
            {narrates && <span className="badge badge-accent">Narrator</span>}
          </div>
          <div className="conn-detail">
            {where}
            {s.model && `, ${s.model}`}
            {s.hasKey && (away ? ", has a key" : `, key ${s.keyHint}`)}
          </div>
        </div>
        {!away && (
          <div className="row">
            {s.kind === "google" && (
              <Button small onClick={onCustom}>
                Custom voices
              </Button>
            )}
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
        )}
      </div>
      {(testing || test || error) && (
        <div className="test-result">
          {testing && (
            <div className="row muted">
              <Spinner label="Testing the voice service" /> Asking whether it is there…
            </div>
          )}
          {test && <Notice kind={test.ok ? "ok" : "error"}>{testWords(test)}</Notice>}
          {error && <Notice>{error}</Notice>}
        </div>
      )}
    </div>
  );
}

const ADDRESS_HINT: Record<VoiceKind, string> = {
  builtin: "",
  elevenlabs: "Leave empty for ElevenLabs' own service.",
  google: "Leave empty for Google's own service.",
  openai: "Where it answers. A voice program on this PC is usually at http://localhost:8880.",
  pretend: "",
};

const KEY_HINT: Record<VoiceKind, string> = {
  builtin: "",
  elevenlabs: "Your ElevenLabs API key. It is saved on this PC only and sent nowhere except ElevenLabs.",
  google: "Your Gemini API key. It is saved on this PC only and sent nowhere except Google. Custom voices you made with the same key, here or in another program, come with it.",
  openai: "Most voice programs on a PC need no key. It is saved on this PC only.",
  pretend: "",
};

const MODEL_HINT: Record<VoiceKind, string> = {
  builtin: "",
  elevenlabs: "Leave empty for the one ElevenLabs picks. Otherwise its name exactly as ElevenLabs lists it.",
  google: `Leave empty for ${DEFAULT_VOICE_MODEL.google}. Otherwise its name exactly as Google lists it.`,
  openai: `Leave empty for ${DEFAULT_VOICE_MODEL.openai}, a name most voice programs take whatever they run.`,
  pretend: "",
};

function ServiceForm({ existing, onSaved, onClose }: { existing?: VoiceServiceInfo; onSaved: (voices: VoicesView) => void; onClose: () => void }) {
  const [kind, setKind] = useState<VoiceKind>(existing?.kind ?? "elevenlabs");
  const [name, setName] = useState(existing?.name ?? "");
  const [baseUrl, setBaseUrl] = useState(existing?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(existing?.model ?? "");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<VoiceTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const input = (): VoiceServiceInput => ({
    name: name.trim() || (kind === "openai" ? "A voice program" : kind === "pretend" ? "Pretend voice" : VOICE_KIND_LABEL[kind]),
    kind,
    baseUrl: kind === "pretend" ? "" : baseUrl.trim(),
    apiKey: kind === "pretend" ? "" : apiKey,
    model: kind === "pretend" ? "" : model.trim(),
  });

  async function runTest(): Promise<void> {
    setTesting(true);
    setTest(null);
    setError(null);
    try {
      setTest(await voiceApi.testService({ ...input(), id: existing?.id }));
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
      onSaved(existing ? await voiceApi.updateService(existing.id, input()) : await voiceApi.createService(input()));
    } catch (err) {
      setError(messageOf(err));
      setSaving(false);
    }
  }

  return (
    <Modal
      title={existing ? `Change ${existing.name}` : "Add a voice service"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => void runTest()} disabled={testing || saving}>
            {testing ? "Testing…" : "Test it"}
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="voice-service-form" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <form id="voice-service-form" className="form" onSubmit={(e) => void save(e)}>
        <div className="form-two">
          <Field label="What kind of voice service">
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as VoiceKind);
                setTest(null);
              }}
            >
              {/* Cerberus's own voice is not added here: it has its own card and buttons. */}
              {VOICE_KINDS.filter((k) => k !== "builtin").map((k) => (
                <option key={k} value={k}>
                  {VOICE_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Name" hint="Only for you, to tell voice services apart.">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
        </div>

        {kind === "pretend" ? (
          <Notice kind="info">
            The pretend voice hums in place of words, lower or higher for each of its three voices. It costs nothing and needs no service, which makes it useful for trying the screens and
            nothing else.
          </Notice>
        ) : (
          <>
            <Field label="Address" hint={ADDRESS_HINT[kind]}>
              <input
                type="text"
                inputMode="url"
                value={baseUrl}
                onChange={(e) => {
                  setBaseUrl(e.target.value);
                  setTest(null);
                }}
                placeholder={kind === "openai" ? "http://localhost:8880" : "The service's own address"}
                spellCheck={false}
                autoComplete="off"
              />
            </Field>
            <Field label="Key" hint={existing?.hasKey ? `A key is saved (${existing.keyHint}). Leave this empty to keep it.` : KEY_HINT[kind]}>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setTest(null);
                }}
                placeholder={existing?.hasKey ? existing.keyHint : kind === "openai" ? "None needed" : ""}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Field label="Model" hint={MODEL_HINT[kind]}>
              <input
                type="text"
                value={model}
                onChange={(e) => {
                  setModel(e.target.value);
                  setTest(null);
                }}
                maxLength={200}
                spellCheck={false}
                autoComplete="off"
              />
            </Field>
          </>
        )}

        <p className="fine">Testing reads nothing aloud and costs nothing: it only asks whether the service is there and takes the key.</p>
        {test && <Notice kind={test.ok ? "ok" : "error"}>{testWords(test)}</Notice>}
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
