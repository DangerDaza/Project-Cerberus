// The form used on more than one screen for an AI connection. The one for a person is people/PersonForm.tsx.

import { useState, type FormEvent } from "react";
import type {
  AppState,
  ConnectionInfo,
  ConnectionInput,
  ConnectionKind,
  ConnectionTestResult,
  Failure,
} from "../shared/types.ts";
import { api, isAway, messageOf, thePc } from "./api.ts";
import { seconds } from "./lib.ts";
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
    blurb: "A proxy running on the PC that speaks Claude's format.",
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
                  ? `Leave empty for Anthropic's own service. For a proxy on ${isAway() ? "the PC Cerberus runs on" : "this PC"}, its address and port, such as http://localhost:42068.`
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
                    ? `Your Anthropic API key. It is saved on ${thePc()} only and sent nowhere except Anthropic.`
                    : `Most proxies and local models need no key. It is saved on ${thePc()} only.`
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
