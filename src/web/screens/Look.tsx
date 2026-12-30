// The look: which theme the app is drawn in, the themes that come with it,
// and making, saving and bringing in your own.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { contrast } from "../../shared/colour.ts";
import { BLOCK, THEMES, themeOf } from "../../shared/theme-list.ts";
import {
  CARETS,
  checkTheme,
  deviceFace,
  deviceFaceName,
  DRESSES,
  FACE_SHAPES,
  FACES,
  greysFor,
  hasStop,
  HEAD_CASES,
  isOwnId,
  LIMITS,
  MARKS,
  PICTURES,
  readTheme,
  paled,
  themeVars,
  type Theme,
} from "../../shared/themes.ts";
import { api, messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { applyTheme } from "../theme.ts";
import { Button, Field, Modal, Notice } from "../ui.tsx";

/** A theme's values as something an element can carry, so that one corner of the page is drawn in another theme. */
function scopeOf(theme: Theme): CSSProperties {
  const { "color-scheme": scheme, ...vars } = themeVars(theme);
  return { ...vars, colorScheme: scheme } as CSSProperties;
}

/** A few words of a story in a theme: new words, older ones, something Evil did, something Chaos did. */
export function Sample({ theme }: { theme: Theme }) {
  return (
    <span className="look-sample" style={scopeOf(theme)} aria-hidden="true">
      <span className="look-sample-head">{theme.name}</span>
      <span className="look-sample-words">
        The lamp gutters and comes back. <span className="look-evil">Someone has been through the drawers.</span>{" "}
        <span className="look-chaos">A gull walks in at the open window.</span> <span className="look-old">Nobody speaks of it afterwards.</span>
      </span>
    </span>
  );
}

const ratio = (a: string, b: string): string => `${(Math.floor(contrast(a, b) * 10) / 10).toFixed(1)} to 1`;

export function LookSection() {
  const { app, setApp } = useApp();
  const look = app.look;
  const on = themeOf(look);
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<Theme | null>(null);
  const [removing, setRemoving] = useState<Theme | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);

  // Leaving the page while a theme is being made puts the chosen one back.
  const lookNow = useRef(look);
  lookNow.current = look;
  useEffect(() => () => applyTheme(themeOf(lookNow.current)), []);

  const choose = (theme: Theme): void => {
    if (theme.id === look.chosen) return;
    setError(null);
    setTold(null);
    // The page changes now; the PC is told beside it.
    applyTheme(theme);
    api
      .chooseTheme(theme.id)
      .then(setApp)
      .catch((err: unknown) => {
        applyTheme(themeOf(lookNow.current));
        setError(messageOf(err));
      });
  };

  const bringIn = (file: File | undefined): void => {
    if (filePicker.current) filePicker.current.value = "";
    if (!file) return;
    setError(null);
    setTold(null);
    if (file.size > 64 * 1024) {
      setError("That file is too large to be a Cerberus theme.");
      return;
    }
    file
      .text()
      .then((text) => api.bringInTheme(text))
      .then(({ id, app: next }) => {
        setApp(next);
        setAll(true);
        const name = next.look.own.find((t) => t.id === id)?.name ?? "The theme";
        setTold(`${name} is in the list. Pick it to use it.`);
      })
      .catch((err: unknown) => setError(messageOf(err)));
  };

  const themes: readonly Theme[] = all ? [...THEMES, ...look.own] : [on];

  return (
    <div className="look">
      <p className="muted">
        {THEMES.length} themes come with Cerberus, and you can make your own. The one you pick is used at once, on every device that plays from this PC. In all of them red is what Evil did and
        blue is what Chaos did.
      </p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {told && (
        <Notice kind="ok" onDismiss={() => setTold(null)}>
          {told}
        </Notice>
      )}

      <ul className="look-list" aria-label="Themes">
        {themes.map((t) => {
          const isOn = t.id === look.chosen;
          const own = isOwnId(t.id);
          return (
            <li key={t.id} className="look-item" data-on={isOn || undefined}>
              <button type="button" className="look-pick" aria-pressed={isOn} aria-label={t.about ? `${t.name}. ${t.about}` : t.name} onClick={() => choose(t)}>
                <span className="look-top">
                  <span className="look-name">
                    {t.name}
                    {isOn && <span className="badge">on now</span>}
                    {own && <span className="badge">made here</span>}
                  </span>
                  {!isOn && <span className="look-use">Use this</span>}
                </span>
                {t.about && <span className="look-about">{t.about}</span>}
                <Sample theme={t} />
              </button>
              <div className="row look-words">
                {own ? (
                  <Button look="quiet" small onClick={() => setEditing(t)}>
                    Change it
                  </Button>
                ) : (
                  <Button look="quiet" small onClick={() => setEditing({ ...t, id: "", name: `My ${t.name}`, about: "" })}>
                    Make my own from this
                  </Button>
                )}
                <a className="btn btn-quiet btn-small" href={api.themeFileUrl(t.id)} download>
                  Save as a file
                </a>
                {own && (
                  <Button look="quiet" small onClick={() => setRemoving(t)}>
                    Delete
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="row">
        <Button onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? "Show only the one that is on" : `Show all ${THEMES.length + look.own.length} themes`}
        </Button>
        <input
          ref={filePicker}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          aria-label="Choose a theme file"
          tabIndex={-1}
          onChange={(e) => bringIn(e.target.files?.[0])}
        />
        <Button onClick={() => filePicker.current?.click()}>Bring one in from a file</Button>
      </div>

      {editing && (
        <ThemeEditor
          start={editing}
          onClose={() => {
            setEditing(null);
            applyTheme(themeOf(lookNow.current));
          }}
          onSaved={(next) => {
            setEditing(null);
            setAll(true);
            setApp(next);
            applyTheme(themeOf(next.look));
          }}
        />
      )}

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
                  api
                    .deleteTheme(id)
                    .then(setApp)
                    .catch((err: unknown) => setError(messageOf(err)));
                }}
              >
                Delete the theme
              </Button>
            </>
          }
        >
          <p>
            The theme is removed from this PC. {removing.id === look.chosen ? `It is the one that is on, so Cerberus goes back to ${BLOCK.name}. ` : ""}
            Save it as a file first if you may want it again.
          </p>
        </Modal>
      )}
    </div>
  );
}

// ---- making one ---------------------------------------------------------------------

type NumberKey = keyof typeof LIMITS;

/** How far one press of an arrow key moves each number. */
const STEP: Partial<Record<NumberKey, number>> = {
  size: 0.5,
  storySize: 0.5,
  small: 0.5,
  nameSize: 0.5,
  lead: 0.01,
  storyLead: 0.01,
  weight: 10,
  strong: 10,
  headWeight: 10,
  youWeight: 10,
  track: 5,
  headTrack: 5,
  column: 10,
};

const UNIT: Partial<Record<NumberKey, string>> = {
  lead: "",
  storyLead: "",
  weight: "",
  strong: "",
  headWeight: "",
  youWeight: "",
  track: "",
  headTrack: "",
  headStretch: "%",
};

const CARET_WORDS: Record<(typeof CARETS)[number], string> = { block: "A block", bar: "A thin bar", under: "A line under the letter" };
const SHAPE_WORDS: Record<(typeof FACE_SHAPES)[number], string> = { tall: "Tall", square: "Square", round: "Round" };
const CASE_WORDS: Record<(typeof HEAD_CASES)[number], string> = { none: "As they are written", upper: "All in capitals", lower: "All in small letters" };
const DRESS_WORDS: Record<(typeof DRESSES)[number], string> = { plain: "Plain: words and thin lines", block: "In blocks, like the front page" };
const PICTURE_WORDS: Record<(typeof PICTURES)[number], string> = { grey: "In greys, so colour stays what a head did", colour: "In their own colours" };

/** True when a theme's greys and lines are the ones Cerberus would work out from its ground and its strongest words. */
function workedOut(t: Theme): boolean {
  const w = greysFor(t.ground, t.text[0]);
  return w.hair === t.hair && w.edge === t.edge && w.text.every((c, i) => c === t.text[i]);
}

function ThemeEditor({ start, onClose, onSaved }: { start: Theme; onClose: () => void; onSaved: (next: ReturnType<typeof useApp>["app"]) => void }) {
  const [draft, setDraft] = useState<Theme>(start);
  const [auto, setAuto] = useState(() => workedOut(start));
  const [ownFace, setOwnFace] = useState(() => deviceFaceName(start.face) ?? "");
  const [ownHead, setOwnHead] = useState(() => deviceFaceName(start.headFace) ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The whole page is the sample: it is drawn in the theme as it is being made.
  useEffect(() => {
    applyTheme({ ...draft, id: "draft" });
  }, [draft]);

  /** Change some of it. Whatever comes in is read the way a file would be, so the draft is always a theme that can be drawn. */
  const set = (patch: Partial<Theme>, greys = auto): void => {
    const next = { ...draft, ...patch };
    const read = readTheme(greys ? { ...next, ...greysFor(next.ground, next.text[0]) } : next);
    if (read.ok) setDraft({ ...read.theme, id: draft.id });
  };

  const problems = checkTheme(draft);
  const stopped = hasStop(problems);
  const named = draft.name.trim().length > 0;

  const save = (): void => {
    setSaving(true);
    setError(null);
    api
      .saveTheme(draft, true)
      .then(({ app }) => onSaved(app))
      .catch((err: unknown) => {
        setSaving(false);
        setError(messageOf(err));
      });
  };

  const number = (key: NumberKey, label: string): ReactNode => {
    const [least, most] = LIMITS[key];
    const unit = UNIT[key] ?? " px";
    return (
      <label className="look-slider" key={key}>
        <span className="field-label">
          {label} <b>{`${draft[key]}${unit}`}</b>
        </span>
        <input type="range" min={least} max={most} step={STEP[key] ?? 1} value={draft[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} />
      </label>
    );
  };

  const faceChoice = (value: string): string => (deviceFaceName(value) !== null ? "device" : value);

  return (
    <Modal
      title={isOwnId(start.id) ? `Change ${start.name}` : "Make your own theme"}
      wide
      onClose={onClose}
      footer={
        <>
          <Button look="primary" disabled={saving || stopped || !named} onClick={save}>
            {saving ? "Saving…" : "Save it and use it"}
          </Button>
          <Button onClick={onClose}>Leave it</Button>
        </>
      }
    >
      <p className="muted">This whole page is drawn in the theme as you change it. Nothing is kept until you save.</p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}

      <div className="form">
        <div className="form-two">
          <Field label="What it is called">
            <input type="text" maxLength={40} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </Field>
          <Field label="A line about it, if you like">
            <input type="text" maxLength={140} value={draft.about} onChange={(e) => setDraft({ ...draft, about: e.target.value })} />
          </Field>
        </div>

        <section className="section">
          <h3>Colours</h3>
          <div className="form-two">
            <ColourField label="The ground: the page itself" value={draft.ground} onChange={(ground) => set({ ground })} />
            <ColourField
              label="The words, at their strongest"
              value={draft.text[0]}
              onChange={(ink) => set({ text: [ink, draft.text[1], draft.text[2], draft.text[3], draft.text[4], draft.text[5]] })}
            />
            <ColourField label="What Evil did" value={draft.evil} onChange={(evil) => set({ evil })} />
            <ColourField label="What Chaos did" value={draft.chaos} onChange={(chaos) => set({ chaos })} />
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => {
                setAuto(e.target.checked);
                if (e.target.checked) set({}, true);
              }}
            />
            <span>Work out the fainter greys and the lines from those two, so that every one of them can be read</span>
          </label>
          {!auto && (
            <div className="form-two">
              {(["Second grey", "Third grey", "Fourth grey", "Fifth grey", "Faintest grey"] as const).map((label, i) => (
                <ColourField
                  key={label}
                  label={label}
                  value={draft.text[i + 1]!}
                  onChange={(c) => {
                    const text = [...draft.text] as Theme["text"];
                    text[i + 1] = c;
                    set({ text }, false);
                  }}
                />
              ))}
              <ColourField label="The hair of a line between rows" value={draft.hair} onChange={(hair) => set({ hair }, false)} />
              <ColourField label="A stronger line, under a box you fill in" value={draft.edge} onChange={(edge) => set({ edge }, false)} />
            </div>
          )}

          <div className="look-sample look-sample-here" aria-hidden="true">
            <span className="look-sample-words">
              The lamp gutters and comes back. <span className="look-evil">Someone has been through the drawers.</span> <span className="look-chaos">A gull walks in at the open window.</span>{" "}
              <span className="look-evil-then">What Evil did, later on.</span> <span className="look-chaos-then">What Chaos did, later on.</span>{" "}
              <span className="look-old">Nobody speaks of it afterwards.</span> <span className="look-faint">The faintest words there are.</span>
            </span>
          </div>

          <dl className="facts look-readings" aria-label="How well it can be read">
            <dt>The words</dt>
            <dd>{ratio(draft.text[0], draft.ground)}</dd>
            <dt>The faintest words</dt>
            <dd>{ratio(draft.text[5], draft.ground)}</dd>
            <dt>What Evil did</dt>
            <dd>
              {ratio(draft.evil, draft.ground)}, and {ratio(paled(draft, "evil"), draft.ground)} once it has paled
            </dd>
            <dt>What Chaos did</dt>
            <dd>
              {ratio(draft.chaos, draft.ground)}, and {ratio(paled(draft, "chaos"), draft.ground)} once it has paled
            </dd>
          </dl>
          <p className="fine">How far each stands off the ground. 4.5 to 1 is the least for words to be read with ease; black on white is 21 to 1.</p>
          {problems.length > 0 && (
            <Notice kind={stopped ? "error" : "info"}>
              {stopped && <p>This can't be saved yet.</p>}
              <ul>
                {problems.map((p) => (
                  <li key={p.text}>{p.text}</li>
                ))}
              </ul>
            </Notice>
          )}
        </section>

        <section className="section">
          <h3>Letters</h3>
          <div className="form-two">
            <Field label="The face of the words">
              <select
                value={faceChoice(draft.face)}
                onChange={(e) => {
                  if (e.target.value !== "device") set({ face: e.target.value });
                  else set({ face: deviceFace(ownFace || "Georgia") });
                }}
              >
                {FACES.filter((f) => !f.headsOnly).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.kind})
                  </option>
                ))}
                <option value="device">One that is installed on this device</option>
              </select>
            </Field>
            <Field label="The face of headings">
              <select
                value={draft.headFace === "" ? "" : faceChoice(draft.headFace)}
                onChange={(e) => {
                  if (e.target.value !== "device") set({ headFace: e.target.value });
                  else set({ headFace: deviceFace(ownHead || "Georgia") });
                }}
              >
                <option value="">The same as the words</option>
                {FACES.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.kind})
                  </option>
                ))}
                <option value="device">One that is installed on this device</option>
              </select>
            </Field>
            {deviceFaceName(draft.face) !== null && (
              <Field label="Its name, for the words" hint="As the device lists it, for example Georgia. A device that does not have it shows its own plain face.">
                <input
                  type="text"
                  maxLength={48}
                  value={ownFace}
                  onChange={(e) => {
                    setOwnFace(e.target.value);
                    set({ face: deviceFace(e.target.value) });
                  }}
                />
              </Field>
            )}
            {deviceFaceName(draft.headFace) !== null && (
              <Field label="Its name, for headings">
                <input
                  type="text"
                  maxLength={48}
                  value={ownHead}
                  onChange={(e) => {
                    setOwnHead(e.target.value);
                    set({ headFace: deviceFace(e.target.value) });
                  }}
                />
              </Field>
            )}
          </div>
          <div className="form-two">
            {number("storySize", "Size of the story's words")}
            {number("size", "Size of words everywhere else")}
            {number("headSize", "Size of headings")}
            {number("column", "Width of the column")}
          </div>
        </section>

        <details className="look-more">
          <summary>Everything else: weights, room, lines and marks</summary>
          <div className="form">
            <section className="section">
              <h3>More about letters</h3>
              <div className="form-two">
                {number("small", "Size of small words")}
                {number("indexSize", "Size of the list of pages")}
                {number("nameSize", "Size of a speaker's name")}
                {number("storyLead", "Height of a line in the story")}
                {number("lead", "Height of a line everywhere else")}
                {number("weight", "Weight of ordinary words")}
                {number("strong", "Weight of strong words")}
                {number("headWeight", "Weight of headings")}
                {number("youWeight", "Weight of your own line")}
                {number("track", "Room between letters")}
                {number("headTrack", "Room between a heading's letters")}
                {number("headStretch", "Width of a heading's letters")}
                <Field label="Headings are written">
                  <select value={draft.headCase} onChange={(e) => set({ headCase: e.target.value as Theme["headCase"] })}>
                    {HEAD_CASES.map((c) => (
                      <option key={c} value={c}>
                        {CASE_WORDS[c]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </section>
            <section className="section">
              <h3>Room and lines</h3>
              <div className="form-two">
                <Field label="How pages are dressed">
                  <select value={draft.dress} onChange={(e) => set({ dress: e.target.value as Theme["dress"] })}>
                    {DRESSES.map((d) => (
                      <option key={d} value={d}>
                        {DRESS_WORDS[d]}
                      </option>
                    ))}
                  </select>
                </Field>
                {number("gap", "Between the parts of a page")}
                {number("row", "Above and below a row of the story")}
                {number("para", "Between two paragraphs")}
                {number("rule", "How thick a line is")}
                {number("underline", "How thick the line under a word is")}
              </div>
            </section>
            <section className="section">
              <h3>Marks and faces</h3>
              <div className="form-two">
                <Field label="What waits where you write">
                  <select value={draft.caret} onChange={(e) => set({ caret: e.target.value as Theme["caret"] })}>
                    {CARETS.map((c) => (
                      <option key={c} value={c}>
                        {CARET_WORDS[c]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="The mark beside the line you write on">
                  <select value={draft.mark} onChange={(e) => set({ mark: e.target.value as Theme["mark"] })}>
                    {MARKS.map((m) => (
                      <option key={m} value={m}>
                        {m === "" ? "No mark" : m}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="The shape of a face">
                  <select value={draft.faceShape} onChange={(e) => set({ faceShape: e.target.value as Theme["faceShape"] })}>
                    {FACE_SHAPES.map((s) => (
                      <option key={s} value={s}>
                        {SHAPE_WORDS[s]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Pictures of people are shown">
                  <select value={draft.pictures} onChange={(e) => set({ pictures: e.target.value as Theme["pictures"] })}>
                    {PICTURES.map((p) => (
                      <option key={p} value={p}>
                        {PICTURE_WORDS[p]}
                      </option>
                    ))}
                  </select>
                </Field>
                {number("faceSize", "Width of a face")}
              </div>
            </section>
          </div>
        </details>
      </div>
    </Modal>
  );
}

/** One colour: the device's own picker, and the colour written out beside it for anyone who has it as letters. */
function ColourField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const [typed, setTyped] = useState(value);
  // What is written follows the colour when it changes anywhere else.
  useEffect(() => setTyped(value), [value]);
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <span className="look-colour">
        <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
        <input
          type="text"
          aria-label={`${label}, as letters`}
          spellCheck={false}
          maxLength={7}
          value={typed}
          onChange={(e) => {
            const v = e.target.value.trim();
            setTyped(v);
            if (/^#[0-9a-f]{6}$/i.test(v)) onChange(v.toLowerCase());
          }}
          onBlur={() => setTyped(value)}
        />
      </span>
    </div>
  );
}
