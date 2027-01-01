// Settings, Extensions: what other people have made, put in from GitHub or
// from files. What one may use is always read before it is put in.

import { useEffect, useRef, useState } from "react";
import { DAY_CAP, EXTENSION_LIMITS, MANIFEST, readManifest, TOPIC, USES, type Extension, type Found, type Manifest, type Offered, type Use } from "../../shared/extensions.ts";
import { api, messageOf } from "../api.ts";
import { ConfirmDelete } from "../deleting.tsx";
import { ago, dollars } from "../lib.ts";
import { Button, Field, Modal, Notice } from "../ui.tsx";

/** One that waits to be put in: from GitHub at an exact version, or out of files. */
type Waiting = { from: "github"; offer: Offered } | { from: "files"; manifest: Manifest; files: { manifest: string; code: string; style: string }; here: Extension | null };

export function ExtensionsSection({ open, onChanged }: { open: boolean; onChanged: () => void }) {
  const [list, setList] = useState<Extension[] | null>(null);
  const [link, setLink] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [removing, setRemoving] = useState<Extension | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const chooser = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    void api.extensions().then(setList, (err: unknown) => setError(messageOf(err)));
  }, [open]);

  async function run(job: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      await job();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const look = (repo: string): Promise<void> => run(async () => setWaiting({ from: "github", offer: await api.lookAtExtension(repo) }));

  const newer = (x: Extension): Promise<void> =>
    run(async () => {
      const offer = await api.lookAtExtension(x.repo);
      if (offer.commit === x.commit) setSaid(`${x.name} is the newest there is.`);
      else setWaiting({ from: "github", offer });
    });

  const choose = (picked: FileList | null): Promise<void> =>
    run(async () => {
      const files = [...(picked ?? [])];
      const named = files.find((f) => f.name === MANIFEST);
      if (!named) throw new Error(`Choose its files together: ${MANIFEST}, and the files that one names.`);
      if (files.some((f) => f.size > EXTENSION_LIMITS.code)) throw new Error("One of its files is larger than an extension may be.");
      const text = await named.text();
      const manifest = readManifest(text);
      if ("why" in manifest) throw new Error(manifest.why);
      const of = async (path: string): Promise<string> => {
        if (!path) return "";
        const file = files.find((f) => f.name === path.split("/").pop());
        if (!file) throw new Error(`Its ${MANIFEST} names "${path}". Choose that file along with it.`);
        return file.text();
      };
      const all = { manifest: text, code: await of(manifest.code), style: await of(manifest.style) };
      setWaiting({ from: "files", manifest, files: all, here: list?.find((x) => !x.repo && x.name === manifest.name) ?? null });
    });

  async function put(w: Waiting): Promise<void> {
    setWaiting(null);
    await run(async () => {
      setList(w.from === "github" ? await api.putExtension(w.offer.repo, w.offer.commit) : await api.putExtensionFiles(w.files));
      setSaid(`${w.from === "github" ? w.offer.manifest.name : w.manifest.name} is in. In a story it has a page of its own under “Everything else”, Extensions.`);
      onChanged();
    });
  }

  const change = (x: Extension, to: { on?: boolean; dayCap?: number }): Promise<void> => run(async () => setList(await api.setExtension(x.id, to)));

  return (
    <section className="section" id="settings-extensions">
      <h3>Extensions</h3>
      <p className="muted">
        Small additions made by other people. Each runs in a closed-off frame: it can't reach the internet, your files or your AI keys, and gets only what it asked for and you agreed to.
      </p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {said && <Notice kind="ok">{said}</Notice>}

      {list?.length === 0 && <p>None yet.</p>}
      {list && list.length > 0 && (
        <ul className="ext-list">
          {list.map((x) => (
            <li key={x.id} data-extension={x.id}>
              <label className="check">
                <input type="checkbox" checked={x.on} disabled={busy} onChange={(e) => void change(x, { on: e.target.checked })} />
                <span>
                  {x.name} <span className="muted">{x.version}</span>
                </span>
              </label>
              <p className="fine">
                {x.about} {x.author && `By ${x.author}. `}
                {x.repo ? (
                  <a href={`https://github.com/${x.repo}`} target="_blank" rel="noreferrer">
                    {x.repo}
                  </a>
                ) : (
                  "Brought in from files."
                )}
              </p>
              <Uses uses={x.uses} />
              {x.uses.includes("ai") && <Cap x={x} onSet={(dayCap) => void change(x, { dayCap })} />}
              <div className="ext-row">
                {x.repo && (
                  <Button small disabled={busy} onClick={() => void newer(x)}>
                    Look for a newer one
                  </Button>
                )}
                <Button small look="danger" disabled={busy} onClick={() => setRemoving(x)}>
                  Remove {x.name}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h4>Put one in</h4>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void look(link);
        }}
      >
        <Field label="A link to it on GitHub" hint="You see what it may use before anything is put in.">
          <input value={link} maxLength={400} placeholder="https://github.com/someone/something" onChange={(e) => setLink(e.target.value)} />
        </Field>
        <div className="ext-row">
          <Button type="submit" disabled={busy || !link.trim()}>
            Look at it
          </Button>
          <Button disabled={busy} onClick={() => void run(async () => setFound(await api.findExtensions()))}>
            Find some on GitHub
          </Button>
          <Button disabled={busy} onClick={() => chooser.current?.click()}>
            Bring one in from files
          </Button>
          <input
            ref={chooser}
            type="file"
            multiple
            hidden
            accept=".json,.js,.css"
            aria-label="An extension's files"
            onChange={(e) => {
              const picked = e.target.files;
              void choose(picked).finally(() => {
                if (chooser.current) chooser.current.value = "";
              });
            }}
          />
        </div>
      </form>

      {found && (
        <>
          <h4>On GitHub</h4>
          <p className="fine">
            {found.length === 0
              ? `Nobody has marked a repository "${TOPIC}" yet.`
              : `Everything whose author marked it "${TOPIC}". Nobody has checked any of it, so put one in at your own risk.`}
          </p>
          {found.length > 0 && (
            <ul className="ext-list">
              {found.map((f) => (
                <li key={f.repo}>
                  <b>{f.repo}</b>{" "}
                  <span className="muted">
                    {f.stars} {f.stars === 1 ? "star" : "stars"}
                    {f.updated && `, changed ${ago(f.updated)}`}
                  </span>
                  {f.about && <p className="fine">{f.about}</p>}
                  <div className="ext-row">
                    <Button small disabled={busy} onClick={() => void look(f.repo)}>
                      Look at {f.repo}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {waiting && <Ask waiting={waiting} onClose={() => setWaiting(null)} onPut={() => void put(waiting)} />}
      {removing && (
        <ConfirmDelete
          title={`Remove ${removing.name}?`}
          word="Remove it"
          onKeep={() => setRemoving(null)}
          onDelete={async () => {
            setList(await api.removeExtension(removing.id));
            setRemoving(null);
            onChanged();
          }}
        >
          <p>It goes from this PC with everything it kept for itself. Your stories stay as they are. To have it back, put it in again.</p>
        </ConfirmDelete>
      )}
    </section>
  );
}

function Uses({ uses, fresh = [], plain }: { uses: Use[]; fresh?: Use[]; plain?: boolean }) {
  if (uses.length === 0) return <p className={plain ? undefined : "fine"}>It uses nothing of yours.</p>;
  return (
    <ul className={plain ? "ext-uses" : "ext-uses fine"}>
      {uses.map((u) => (
        <li key={u}>
          {fresh.includes(u) && <b>New: </b>}
          {USES[u]}
        </li>
      ))}
    </ul>
  );
}

function Ask({ waiting, onClose, onPut }: { waiting: Waiting; onClose: () => void; onPut: () => void }) {
  const m = waiting.from === "github" ? waiting.offer.manifest : waiting.manifest;
  const here = waiting.from === "github" ? waiting.offer.here : waiting.here && { version: waiting.here.version, newUses: m.uses.filter((u) => !waiting.here!.uses.includes(u)) };
  return (
    <Modal
      title={here ? `Change ${m.name} to ${m.version}?` : `Put in ${m.name}?`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{here ? "Keep the one I have" : "Leave it out"}</Button>
          <Button look="primary" onClick={onPut}>
            {here ? "Change it" : "Put it in"}
          </Button>
        </>
      }
    >
      <div className="confirm-words">
        {m.about && <p>{m.about}</p>}
        <p>
          {here ? `You have version ${here.version}. ` : `Version ${m.version}. `}
          {m.author && `By ${m.author}. `}
          {waiting.from === "github" ? `From github.com/${waiting.offer.repo}.` : "From files on this device."}
        </p>
        {m.uses.length > 0 && <p>It will be able to:</p>}
        <Uses plain uses={m.uses} fresh={here ? here.newUses : []} />
        <p>It never gets your AI keys and can't reach the internet. Nobody has checked it: put it in only if you trust who made it.</p>
      </div>
    </Modal>
  );
}

/** What it may cost in a day, and what it has cost. */
function Cap({ x, onSet }: { x: Extension; onSet: (dayCap: number) => void }) {
  const [text, setText] = useState(String(x.dayCap));
  useEffect(() => setText(String(x.dayCap)), [x.dayCap]);
  const keep = (): void => {
    const n = Number(text);
    if (text.trim() === "" || !Number.isFinite(n) || n < 0) setText(String(x.dayCap));
    else if (Math.min(DAY_CAP.most, n) !== x.dayCap) onSet(Math.min(DAY_CAP.most, n));
    else setText(String(x.dayCap));
  };
  return (
    <Field
      label={`Most ${x.name} may spend in a day, in dollars`}
      hint={`Today: ${dollars(x.today.usd)} for ${x.today.asked} ${x.today.asked === 1 ? "question" : "questions"}. Since it was put in: ${dollars(x.totalUsd)}. All estimated. An AI of your own, or one whose price Cerberus doesn't know, counts as nothing; ${EXTENSION_LIMITS.perDay} questions a day is the most either way.`}
    >
      <input type="number" min={0} max={DAY_CAP.most} step={0.1} value={text} onChange={(e) => setText(e.target.value)} onBlur={keep} />
    </Field>
  );
}
