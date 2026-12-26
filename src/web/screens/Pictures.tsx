// The part of Settings about pictures: where ComfyUI is, the ways to draw,
// and which one portraits and scenes are drawn with.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { EVERY_CHOICES, WAY_KINDS, WAY_KIND_LABEL, WORKFLOW_MAX, type ComfyFiles, type ComfyTest, type PictureJob, type PicturesView, type Way, type WayInput, type WayKind } from "../../shared/pictures.ts";
import { messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { pictureApi } from "../pictures/api.ts";
import { setPictures, usePictures } from "../pictures/store.ts";
import { Button, Field, Modal, Notice, Spinner } from "../ui.tsx";

export function PicturesSection() {
  const { app } = useApp();
  const pictures = usePictures();
  const [editing, setEditing] = useState<Way | "new" | null>(null);
  const [removing, setRemoving] = useState<Way | null>(null);
  const [error, setError] = useState<string | null>(null);
  // True on a phone or any other device than the PC Cerberus runs on.
  const away = app.door === "outside";

  if (!pictures) return <div className="card">{<Spinner label="Looking" />}</div>;
  const { ways, job } = pictures;

  const save = (change: Partial<PictureJob>): void => {
    setError(null);
    setPictures({ ...pictures, job: { ...job, ...change } });
    pictureApi
      .setJob(change)
      .then(setPictures)
      .catch((err: unknown) => {
        setError(messageOf(err));
        setPictures(pictures);
      });
  };
  const pick = (key: "portrait" | "scene", label: string, hint: string) => (
    <Field label={label} hint={hint}>
      <select value={job[key]} onChange={(e) => save({ [key]: e.target.value })}>
        {ways.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <div className="pictures" data-pictures={pictures.on ? "on" : "off"}>
      <p className="muted">
        Cerberus can draw the people and the moments of a story with ComfyUI, on your own graphics card. ComfyUI can run on this PC or on another computer. Only Cerberus ever talks to it, so
        pictures work from your phone too.
      </p>

      <div className="section-head">
        <h4>Where ComfyUI is</h4>
      </div>
      {away ? <p className="muted">{pictures.on ? "It is set up." : "It is not set up yet."} The address and the ways to draw are changed at the PC Cerberus runs on.</p> : <AddressForm view={pictures} />}

      <div className="section-head">
        <h4>Ways to draw</h4>
        {!away && <Button onClick={() => setEditing("new")}>Add a way</Button>}
      </div>
      <div className="card-list">
        {ways.map((w) => (
          <div className="card" key={w.id} data-way={w.name}>
            <div className="conn">
              <div className="conn-main">
                <div className="conn-name">
                  {w.name}
                  {job.portrait === w.id && <span className="badge badge-accent">Portraits</span>}
                  {job.scene === w.id && <span className="badge badge-accent">Scenes</span>}
                </div>
                <div className="conn-detail">{w.kind === "own" ? "A workflow of your own" : w.model || WAY_KIND_LABEL[w.kind]}</div>
              </div>
              {!away && (
                <div className="row">
                  <Button small onClick={() => setEditing(w)}>
                    Change
                  </Button>
                  {ways.length > 1 && (
                    <Button small look="danger" onClick={() => setRemoving(w)}>
                      Delete
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="form">
        {pick("portrait", "Draw portraits with", "Drawn on a person's own page, with Draw a picture.")}
        {pick("scene", "Draw scenes with", "Drawn in a story, with Picture this beside a reply. Draw again, under a picture, can use another way for that one.")}
        <Field label="Draw scenes by themselves" hint="The note-taker's AI describes the moment first, which is one more request to it for each picture.">
          <select value={job.every} onChange={(e) => save({ every: Number(e.target.value) })}>
            {EVERY_CHOICES.map((n) => (
              <option key={n} value={n}>
                {n === 0 ? "No, only when I ask" : n === 1 ? "After every reply" : `After every ${n} replies`}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {error && <Notice>{error}</Notice>}

      {editing && (
        <WayForm
          existing={editing === "new" ? undefined : editing}
          asks={pictures.on}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setPictures(next);
            setEditing(null);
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
                  setRemoving(null);
                  pictureApi
                    .removeWay(removing.id)
                    .then(setPictures)
                    .catch((err: unknown) => setError(messageOf(err)));
                }}
              >
                Delete this way to draw
              </Button>
            </>
          }
        >
          <p>Pictures already drawn with it stay where they are. Nothing in ComfyUI is touched.</p>
        </Modal>
      )}
    </div>
  );
}

function AddressForm({ view }: { view: PicturesView }) {
  const [address, setAddress] = useState(view.address);
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [test, setTest] = useState<ComfyTest | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(what: "test" | "save", to = address): Promise<void> {
    setBusy(what);
    setTest(null);
    setError(null);
    try {
      if (what === "save") {
        const next = await pictureApi.setAddress(to);
        setPictures(next);
        setAddress(next.address);
        if (!next.address) return;
        to = next.address;
      }
      setTest(await pictureApi.test(to));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        void run("save");
      }}
    >
      <Field label="ComfyUI answers at" hint="On this PC it is usually http://127.0.0.1:8188. On another computer, put that computer in place of 127.0.0.1, as in http://studio-pc:8188. ComfyUI there has to let other computers in.">
        <input type="text" inputMode="url" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="http://127.0.0.1:8188" spellCheck={false} autoComplete="off" maxLength={500} />
      </Field>
      <div className="row">
        <Button look="primary" type="submit" disabled={busy !== null || !address.trim()}>
          {busy === "save" ? "Saving…" : "Save"}
        </Button>
        <Button onClick={() => void run("test")} disabled={busy !== null || !address.trim()}>
          {busy === "test" ? "Testing…" : "Test it"}
        </Button>
        {view.on && (
          <Button onClick={() => void run("save", "")} disabled={busy !== null}>
            Switch pictures off
          </Button>
        )}
      </div>
      {test && <Notice kind={test.ok ? "ok" : "error"}>{test.ok ? `ComfyUI answers${test.version ? `, version ${test.version}` : ""}.` : test.error}</Notice>}
      {error && <Notice>{error}</Notice>}
    </form>
  );
}

const EMPTY: WayInput = { name: "", kind: "own", model: "", clip: "", vae: "", workflow: "", before: "", avoid: "" };

function WayForm({ existing, asks, onSaved, onClose }: { existing?: Way; /** True when there is a ComfyUI to ask. */ asks: boolean; onSaved: (next: PicturesView) => void; onClose: () => void }) {
  const [w, setW] = useState<WayInput>(existing ?? EMPTY);
  const [files, setFiles] = useState<ComfyFiles | null>(null);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [missing, setMissing] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const set = (change: Partial<WayInput>): void => {
    setW((old) => ({ ...old, ...change }));
    setMissing(null);
  };

  useEffect(() => {
    if (!asks) return;
    let gone = false;
    void pictureApi
      .files()
      .then((f) => {
        if (!gone) setFiles(f);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [asks]);

  async function check(): Promise<void> {
    setBusy("check");
    setError(null);
    setMissing(null);
    try {
      setMissing((await pictureApi.checkWay(w)).missing);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(null);
    }
  }

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy("save");
    setError(null);
    try {
      onSaved(existing ? await pictureApi.changeWay(existing.id, w) : await pictureApi.addWay(w));
    } catch (err) {
      setError(messageOf(err));
      setBusy(null);
    }
  }

  const file = (key: "model" | "clip" | "vae", label: string, list: string[]) => (
    <Field label={label}>
      {list.length > 0 ? (
        <select value={w[key]} onChange={(e) => set({ [key]: e.target.value })}>
          {!list.includes(w[key]) && <option value={w[key]}>{w[key] ? `${w[key]} (not in ComfyUI)` : "Choose one"}</option>}
          {list.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      ) : (
        <input type="text" value={w[key]} onChange={(e) => set({ [key]: e.target.value })} maxLength={300} spellCheck={false} autoComplete="off" />
      )}
    </Field>
  );
  const own = w.kind === "own";
  const wants = (word: string): boolean => !own || w.workflow.includes(`%${word}%`);

  return (
    <Modal
      wide
      title={existing ? `Change ${existing.name}` : "Add a way to draw"}
      onClose={onClose}
      footer={
        <>
          {asks && (
            <Button onClick={() => void check()} disabled={busy !== null}>
              {busy === "check" ? "Checking…" : "Check it"}
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="way-form" disabled={busy !== null}>
            {busy === "save" ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <form id="way-form" className="form" onSubmit={(e) => void save(e)}>
        <div className="form-two">
          <Field label="Name">
            <input type="text" value={w.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} />
          </Field>
          <Field label="What it draws with">
            <select value={w.kind} onChange={(e) => set({ kind: e.target.value as WayKind })}>
              {WAY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {WAY_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {own && (
          <>
            <Field
              label="The workflow"
              hint="In ComfyUI, open the workflow and use Export (API). Put %prompt% where the description goes and %negative_prompt% where the words to avoid go. %width%, %height% and %seed% are filled in too."
            >
              <textarea value={w.workflow} onChange={(e) => set({ workflow: e.target.value })} rows={6} maxLength={WORKFLOW_MAX} spellCheck={false} />
            </Field>
            <div className="row">
              <Button onClick={() => chooser.current?.click()}>Choose a workflow file</Button>
              <input
                ref={chooser}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                tabIndex={-1}
                aria-label="Workflow file"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = "";
                  if (!chosen) return;
                  void chosen.text().then((text) => set({ workflow: text, name: w.name || chosen.name.replace(/\.json$/i, "").slice(0, 80) }));
                }}
              />
            </div>
          </>
        )}
        {wants("model") && file("model", "Model", files?.models ?? [])}
        {(wants("clip") || wants("vae")) && (
          <div className="form-two">
            {wants("clip") && file("clip", "Text encoder", files?.clips ?? [])}
            {wants("vae") && file("vae", "VAE", files?.vaes ?? [])}
          </div>
        )}
        <Field label="Style, put in front of every description">
          <textarea value={w.before} onChange={(e) => set({ before: e.target.value })} rows={2} maxLength={1000} />
        </Field>
        <Field label="What to keep out of the picture">
          <textarea value={w.avoid} onChange={(e) => set({ avoid: e.target.value })} rows={2} maxLength={1000} />
        </Field>
        {missing && (missing.length === 0 ? <Notice kind="ok">ComfyUI has everything this needs.</Notice> : <Notice>{missing.join(" ")}</Notice>)}
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
