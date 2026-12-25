// Cerberus's own voice in Settings: what it is, the download that only ever
// starts here, trying it, and taking it off the PC again.

import { useEffect, useState } from "react";
import type { BuiltinTryResult, BuiltinVoiceStatus } from "../../shared/voice.ts";
import { messageOf } from "../api.ts";
import { seconds } from "../lib.ts";
import { Button, Modal, Notice, Spinner } from "../ui.tsx";
import { voiceApi } from "../voice/api.ts";
import { refreshVoices, setVoices } from "../voice/store.ts";

/** Where the licence of the voice's model can be read in full. */
const LICENCE = "https://huggingface.co/Supertone/supertonic/blob/main/LICENSE";

/**
 * What the model's licence (the BigScience Open RAIL-M License) says it must
 * not be used for: all thirteen of its restrictions, in its own order, in
 * plain words. The licence itself is what counts; the screen says so.
 */
const NOT_FOR = [
  "in any way that breaks the law",
  "to exploit or harm children",
  "to make or spread false information meant to harm others",
  "to make or spread personal details that could be used to harm someone",
  "to put what it made in front of others without saying clearly that a machine made it",
  "to defame, belittle or harass anyone",
  "to pass as a real person without their consent",
  "to make decisions by machine alone that affect someone's legal rights or bind them to something",
  "to treat people unfairly, or harm them, because of how they behave or what they are thought to be like",
  "to take advantage of a group's weaknesses (their age, or their social, physical or mental state) in a way likely to harm someone",
  "to treat people unfairly because of traits the law protects",
  "to give medical advice or read medical results",
  "to produce information for courts, policing, immigration or asylum, such as guessing that someone will commit a crime",
];

function megabytes(bytes: number): string {
  return (bytes / 1_000_000).toFixed(0);
}

/** What trying it found, in a sentence or two. */
function tryWords(found: BuiltinTryResult): string {
  if (!found.ok) return found.error;
  const pace = found.ms > 0 && found.soundMs > 0 ? found.soundMs / found.ms : 0;
  const how = pace >= 1.5 ? `about ${pace.toFixed(1)} times faster than it is spoken` : pace >= 1 ? "about as fast as it is spoken" : "slower than it is spoken, so reading will have gaps on this PC";
  const first = found.warm ? "" : " That includes starting the voice, which only the first reading pays for. Try again to see its usual pace.";
  return `It works. A line that lasts ${seconds(found.soundMs)} was ready in ${seconds(found.ms)}: ${how}.${first}`;
}

export function OwnVoice({ own, away, narrates }: { own: BuiltinVoiceStatus; away: boolean; narrates: boolean }) {
  const [asking, setAsking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [trying, setTrying] = useState(false);
  const [found, setFound] = useState<BuiltinTryResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A download moves on without anything being pressed here.
  const fetching = own.fetching;
  const moving = fetching !== null;
  useEffect(() => {
    if (!moving) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshVoices();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [moving]);

  async function tryIt(): Promise<void> {
    setTrying(true);
    setFound(null);
    setError(null);
    try {
      setFound(await voiceApi.tryOwn());
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setTrying(false);
    }
  }

  const state = !own.installed ? "missing" : fetching ? "downloading" : own.downloaded ? "here" : "not-here";
  return (
    <div className="card" data-own-voice={state}>
      <div className="conn">
        <div className="conn-main">
          <div className="conn-name">
            Cerberus's own voice
            <span className="badge">Free, no key</span>
            {narrates && <span className="badge badge-accent">Narrator</span>}
          </div>
          <div className="conn-detail">
            {state === "here" ? "On this PC. Ten voices, English only." : state === "downloading" ? "Being downloaded." : `Not on this PC yet. About ${own.megabytes} MB to download.`}
          </div>
        </div>
        {!away && state === "here" && (
          <div className="row">
            <Button small onClick={() => void tryIt()} disabled={trying}>
              {trying ? "Reading…" : "Try it"}
            </Button>
            <Button small look="danger" onClick={() => setRemoving(true)}>
              Remove
            </Button>
          </div>
        )}
        {!away && state === "not-here" && (
          <div className="row">
            <Button small onClick={() => setAsking(true)}>
              Download the voice ({own.megabytes} MB)
            </Button>
          </div>
        )}
      </div>

      <p className="fine">
        A small voice model that Cerberus runs itself, on the PC, in the background: no key, no other program to keep open, nothing to pay, and nothing it reads leaves the PC. It reads English
        only. Its files are not part of Cerberus. They are downloaded once, and only when you ask for them here.
      </p>

      {state === "missing" && (
        <Notice>
          This copy of Cerberus was installed without the part that runs its own voice. Run <code>npm install</code> in the Cerberus folder on the PC, or add a voice service below.
        </Notice>
      )}
      {state === "not-here" && away && <p className="muted">It has not been downloaded yet. That is done at the PC Cerberus runs on.</p>}
      {fetching && (
        <p role="status">
          Downloading: {megabytes(fetching.loaded)} of {fetching.total > 0 ? megabytes(fetching.total) : own.megabytes} MB.
        </p>
      )}
      {own.error && !fetching && <Notice>{own.error}</Notice>}
      {(trying || found || error) && (
        <div className="test-result">
          {trying && (
            <div className="row muted">
              <Spinner label="Trying Cerberus's own voice" /> Having it read one line…
            </div>
          )}
          {found && <Notice kind={found.ok ? "ok" : "error"}>{tryWords(found)}</Notice>}
          {error && <Notice>{error}</Notice>}
        </div>
      )}

      {asking && (
        <Modal
          wide
          title="Download Cerberus's own voice?"
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button onClick={() => setAsking(false)}>Not now</Button>
              <Button
                look="primary"
                onClick={() => {
                  setAsking(false);
                  setError(null);
                  setFound(null);
                  voiceApi
                    .fetchOwn()
                    .then(setVoices)
                    .catch((err: unknown) => setError(messageOf(err)));
                }}
              >
                I have read this. Download the voice
              </Button>
            </>
          }
        >
          <p>
            The voice is Supertonic, a small model made by Supertone. About {own.megabytes} MB is downloaded once from huggingface.co and kept in Cerberus's data folder, under “models”. Nothing
            about your stories is sent anywhere, and after this it works with no internet.
          </p>
          <p>Its makers let anyone use it for free, under a licence that says what it must not be used for. By downloading it you agree not to use the voice:</p>
          <ol className="rule-list">
            {NOT_FOR.map((use) => (
              <li key={use}>{use}</li>
            ))}
          </ol>
          <p>
            So if you share a recording of it, say that a machine made it. Its makers claim no rights in what it reads. This is the licence in plain words;{" "}
            <a href={LICENCE} target="_blank" rel="noreferrer">
              the licence itself
            </a>{" "}
            (the BigScience Open RAIL-M License) is what counts.
          </p>
        </Modal>
      )}

      {removing && (
        <Modal
          title="Remove Cerberus's own voice from this PC?"
          onClose={() => setRemoving(false)}
          footer={
            <>
              <Button onClick={() => setRemoving(false)}>Keep it</Button>
              <Button
                look="danger"
                onClick={() => {
                  setRemoving(false);
                  setFound(null);
                  voiceApi
                    .removeOwn()
                    .then(setVoices)
                    .catch((err: unknown) => setError(messageOf(err)));
                }}
              >
                Remove the voice
              </Button>
            </>
          }
        >
          <p>
            Its files (about {own.megabytes} MB) are removed from this PC, and nothing else is. Anyone who was read in it is read in the Narrator's voice from now on.
            {narrates && " The Narrator will have no voice until you pick another."} It can be downloaded again whenever you like.
          </p>
        </Modal>
      )}
    </div>
  );
}
