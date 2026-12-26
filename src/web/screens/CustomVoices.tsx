// Custom voices on Google's voice service: the ones you made yourself, which
// Google keeps with your key. Listed with when each runs out, made from a few
// written sentences or from a recording, and deleted. All of it at the PC:
// the button that opens this is not there on another device.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  CUSTOM_VOICE_CONSENT,
  CUSTOM_VOICE_DESCRIPTION_MAX,
  CUSTOM_VOICE_NAME_MAX,
  CUSTOM_VOICE_SAMPLE_SECONDS,
  type CustomVoice,
  type CustomVoicesView,
  type MadeVoice,
  type VoicePick,
  type VoiceServiceInfo,
} from "../../shared/voice.ts";
import { messageOf } from "../api.ts";
import { Button, Field, Modal, Notice, Spinner } from "../ui.tsx";
import { voiceApi } from "../voice/api.ts";
import { ReadingNotice } from "../voice/Listen.tsx";
import { reader, sampleKey } from "../voice/player.ts";
import { clipOf, soundOfText, startRecording, textOfBytes, type Clip, type Recording } from "../voice/recording.ts";
import { setVoices, voicesChanged } from "../voice/store.ts";

/** How long before a voice runs out the screen starts to say so plainly. */
const SOON_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** When Google stops keeping a voice, in a few words. Empty when Google did not say. */
export function keptWords(expires: string, now: number = Date.now()): { words: string; soon: boolean } {
  const at = Date.parse(expires);
  if (!Number.isFinite(at)) return { words: "", soon: false };
  const day = new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  const days = Math.ceil((at - now) / DAY_MS);
  if (days <= 0) return { words: `Ran out on ${day}`, soon: true };
  if (days <= SOON_DAYS) return { words: `Runs out on ${day}, in ${days} ${days === 1 ? "day" : "days"}`, soon: true };
  return { words: `Kept until ${day}`, soon: false };
}

const HOW: Record<CustomVoice["how"], string> = { described: "From a description", recorded: "From a recording", "": "" };

type Mode = "list" | "describe" | "record";

export function CustomVoices({ service, narrator, speed, onClose }: { service: VoiceServiceInfo; narrator: VoicePick | null; speed: number; onClose: () => void }) {
  const [view, setView] = useState<CustomVoicesView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("list");
  const [removing, setRemoving] = useState<CustomVoice | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback((): Promise<void> => {
    setError(null);
    return voiceApi
      .customVoices(service.id)
      .then(setView)
      .catch((err: unknown) => setError(messageOf(err)));
  }, [service.id]);
  useEffect(() => {
    void load();
  }, [load]);

  // Whatever was being heard stops when this is closed.
  useEffect(() => () => reader.stop(), []);

  /** A voice was made or deleted: every list of this service's voices asks again. */
  const changed = (): void => {
    voicesChanged(service.id);
    void load();
  };

  if (mode === "describe") {
    return (
      <Describe
        service={service}
        speed={speed}
        full={view !== null && view.voices.length >= view.most}
        onChanged={changed}
        onBack={() => {
          setMode("list");
          void load();
        }}
      />
    );
  }
  if (mode === "record") {
    return (
      <FromRecording
        service={service}
        speed={speed}
        onChanged={changed}
        onBack={() => {
          setMode("list");
          void load();
        }}
      />
    );
  }

  if (removing) {
    const narrates = narrator?.service === service.id && narrator.voice === removing.id;
    return (
      <Modal
        title={`Delete ${removing.name}?`}
        onClose={() => setRemoving(null)}
        footer={
          <>
            <Button onClick={() => setRemoving(null)} disabled={deleting}>
              Keep it
            </Button>
            <Button
              look="danger"
              disabled={deleting}
              onClick={() => {
                const gone = removing;
                setDeleting(true);
                voiceApi
                  .deleteCustomVoice(service.id, gone.id)
                  .then((next) => {
                    setVoices(next);
                    setRemoving(null);
                    changed();
                  })
                  .catch((err: unknown) => {
                    setRemoving(null);
                    setError(messageOf(err));
                  })
                  .finally(() => setDeleting(false));
              }}
            >
              {deleting ? "Deleting…" : "Delete the voice"}
            </Button>
          </>
        }
      >
        <p>
          Google stops keeping this voice, and it cannot be had back. It is gone for every program that uses the same key, not only for Cerberus.
          {removing.how === "described" && " A voice made again from the same description may not sound the same."}
          {removing.how === "recorded" && " To have it again it would have to be recorded again."}
        </p>
        <p>
          Anyone who was read in it is read in the Narrator's voice from now on.
          {narrates && " The Narrator is read in it, and will have no voice until you pick another."}
        </p>
      </Modal>
    );
  }

  const count = view?.voices.length ?? 0;
  const full = view !== null && count >= view.most;
  return (
    <Modal
      title={`Custom voices on ${service.name}`}
      wide
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => setMode("describe")} disabled={view === null || full}>
            Make one from a description
          </Button>
          <Button onClick={() => setMode("record")} disabled={view === null || full}>
            Make one from a recording
          </Button>
          <Button look="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="custom-voices" data-custom-voices={view === null ? (error ? "failed" : "asking") : "listed"}>
        <p className="muted">
          Voices you made yourself. Google keeps them with your key, so a voice made in another program with the same key is here too, and one made here is there. Google keeps each for a
          year.
        </p>
        {view === null && !error && (
          <div className="row muted">
            <Spinner label="Asking Google for your custom voices" /> Asking Google…
          </div>
        )}
        {error && <Notice>{error}</Notice>}
        {view !== null && count === 0 && <p className="muted">None yet. Make one below, and it can be picked for the Narrator or for any person.</p>}
        {view !== null && count > 0 && (
          <div className="card-list">
            {view.voices.map((v) => (
              <VoiceRow key={v.id} service={service} voice={v} speed={speed} narrates={narrator?.service === service.id && narrator.voice === v.id} onRemove={() => setRemoving(v)} />
            ))}
          </div>
        )}
        {view !== null && (
          <p className="fine" data-custom-voices-count={count}>
            {count} of the {view.most} that Google keeps for one key.{full && " That is all of them: delete one you don't use to make room for another."}
          </p>
        )}
        <ReadingNotice />
      </div>
    </Modal>
  );
}

function useHearing(pick: VoicePick): boolean {
  const key = sampleKey(pick);
  return useSyncExternalStore(reader.subscribe, () => {
    const r = reader.now();
    return r.what === "sample" && r.sample === key;
  });
}

function HearIt({ pick, speed }: { pick: VoicePick; speed: number }) {
  const hearing = useHearing(pick);
  return (
    <Button
      small
      onClick={() => {
        if (hearing) reader.stop();
        else reader.hear(pick, speed);
      }}
    >
      {hearing ? "Stop" : "Hear it"}
    </Button>
  );
}

function VoiceRow({ service, voice: v, speed, narrates, onRemove }: { service: VoiceServiceInfo; voice: CustomVoice; speed: number; narrates: boolean; onRemove: () => void }) {
  const kept = keptWords(v.expires);
  return (
    <div className="card" data-custom-voice={v.name}>
      <div className="conn">
        <div className="conn-main">
          <div className="conn-name">
            {v.name}
            {HOW[v.how] && <span className="badge">{HOW[v.how]}</span>}
            {narrates && <span className="badge badge-accent">Narrator</span>}
          </div>
          <div className="conn-detail">{kept.soon ? <b>{kept.words}</b> : kept.words}</div>
        </div>
        <div className="row">
          <HearIt pick={{ service: service.id, voice: v.id, label: v.name }} speed={speed} />
          <Button small look="danger" onClick={onRemove}>
            Delete
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Sound that came as text, as an address an audio player takes. Let go of when it is no longer shown. */
function useSoundUrl(sample: MadeVoice["sample"] | null): string | null {
  const url = useMemo(() => (sample ? URL.createObjectURL(soundOfText(sample.data, sample.kind)) : null), [sample]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return url;
}

/**
 * A voice that was just made: how it sounds, and the choice to keep it or
 * not. Google keeps it already, so "not this one" has Google let go of it.
 */
function JustMade({
  service,
  made,
  speed,
  onKeep,
  onDropped,
}: {
  service: VoiceServiceInfo;
  made: MadeVoice;
  speed: number;
  onKeep: () => void;
  /** It was deleted again, or could not be: the sentence says which. */
  onDropped: (error: string | null) => void;
}) {
  const url = useSoundUrl(made.sample);
  const [dropping, setDropping] = useState(false);
  return (
    <div className="form" data-voice-made={made.voice.name}>
      <Notice kind="ok">
        “{made.voice.name}” is made, and Google keeps it for you.
        {made.voice.expires && ` ${keptWords(made.voice.expires).words}.`}
      </Notice>
      {url ? (
        <>
          <p className="muted">This is how Google says it sounds:</p>
          <audio controls autoPlay src={url} aria-label={`How ${made.voice.name} sounds`} />
        </>
      ) : (
        <div className="row">
          <span className="muted">Google sent no sample along. This reads a line in it:</span>
          <HearIt pick={{ service: service.id, voice: made.voice.id, label: made.voice.name }} speed={speed} />
        </div>
      )}
      <ReadingNotice />
      <div className="row">
        <Button look="primary" onClick={onKeep} disabled={dropping}>
          Keep it
        </Button>
        <Button
          look="danger"
          disabled={dropping}
          onClick={() => {
            setDropping(true);
            reader.stop();
            voiceApi
              .deleteCustomVoice(service.id, made.voice.id)
              .then((next) => {
                setVoices(next);
                onDropped(null);
              })
              .catch((err: unknown) => onDropped(messageOf(err)));
          }}
        >
          {dropping ? "Deleting…" : "Not this one, delete it"}
        </Button>
      </div>
      <p className="fine">Kept, it can be picked for the Narrator or for any person, wherever a voice is picked.</p>
    </div>
  );
}

function Describe({ service, speed, full, onChanged, onBack }: { service: VoiceServiceInfo; speed: number; full: boolean; onChanged: () => void; onBack: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState<MadeVoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function make(e: FormEvent): Promise<void> {
    e.preventDefault();
    setMaking(true);
    setError(null);
    setNote(null);
    try {
      setMade(await voiceApi.describeVoice(service.id, { name, description }));
      onChanged();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setMaking(false);
    }
  }

  return (
    <Modal
      title="Make a voice from a description"
      wide
      onClose={onBack}
      footer={
        made ? undefined : (
          <>
            <Button onClick={onBack} disabled={making}>
              Back
            </Button>
            <Button look="primary" type="submit" form="describe-voice-form" disabled={making || full || !name.trim() || !description.trim()}>
              {making ? "Google is making it…" : "Make the voice"}
            </Button>
          </>
        )
      }
    >
      {made ? (
        <JustMade
          service={service}
          made={made}
          speed={speed}
          onKeep={onBack}
          onDropped={(failed) => {
            setMade(null);
            onChanged();
            if (failed) setError(failed);
            else setNote("That one is deleted. Change the description and try again, or go back.");
          }}
        />
      ) : (
        <form id="describe-voice-form" className="form" onSubmit={(e) => void make(e)}>
          <p className="muted">
            Say in a sentence or two how the voice should sound, and Google makes it: about how old, a man or a woman or neither, high or low, smooth or rough, and any accent. For example:
            “A woman in her sixties with a low, dry voice and a trace of a northern accent.”
          </p>
          <Field label="Name" hint="What you will pick it by. Often the person it is for.">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={CUSTOM_VOICE_NAME_MAX} autoComplete="off" />
          </Field>
          <Field label="How it should sound">
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={CUSTOM_VOICE_DESCRIPTION_MAX} rows={4} />
          </Field>
          <p className="fine">
            What you type here goes to Google, and nothing else does. Google keeps the voice the moment it is made, so each one made takes one of your places until you delete it. Google's
            price list names no charge for making a voice; your plan with Google decides. Reading in it costs what any Google voice costs.
          </p>
          {full && <Notice>Google keeps no more voices for this key. Delete one you don't use first.</Notice>}
          {note && <Notice kind="info">{note}</Notice>}
          {error && <Notice>{error}</Notice>}
        </form>
      )}
    </Modal>
  );
}

function FromRecording({ service, speed, onChanged, onBack }: { service: VoiceServiceInfo; speed: number; onChanged: () => void; onBack: () => void }) {
  const [mine, setMine] = useState(false);
  const [name, setName] = useState("");
  const [sample, setSample] = useState<Clip | null>(null);
  const [consent, setConsent] = useState<Clip | null>(null);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState<MadeVoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function make(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!sample || !consent || !mine) return;
    setMaking(true);
    setError(null);
    setNote(null);
    try {
      setMade(await voiceApi.recordVoice(service.id, { name, sample: textOfBytes(sample.bytes), consent: textOfBytes(consent.bytes) }));
      onChanged();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setMaking(false);
    }
  }

  return (
    <Modal
      title="Make a voice from a recording"
      wide
      onClose={onBack}
      footer={
        made ? undefined : (
          <>
            <Button onClick={onBack} disabled={making}>
              Back
            </Button>
            <Button look="primary" type="submit" form="record-voice-form" disabled={making || !mine || !sample || !consent || !name.trim()}>
              {making ? "Google is making it…" : "Make the voice"}
            </Button>
          </>
        )
      }
    >
      {made ? (
        <JustMade
          service={service}
          made={made}
          speed={speed}
          onKeep={onBack}
          onDropped={(failed) => {
            setMade(null);
            onChanged();
            if (failed) setError(failed);
            else setNote("That one is deleted. Record again and try once more, or go back.");
          }}
        />
      ) : (
        <form id="record-voice-form" className="form" onSubmit={(e) => void make(e)}>
          <p className="muted">
            Google can make a voice that sounds like a real person from a short recording of them. It only does so when the same person also says aloud that they agree, and it checks that
            one person speaks in both recordings.
          </p>
          <label className="check">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
            <span>
              This is my own voice, or the voice of an adult who is here with me and agrees to it
              <span className="field-hint" style={{ display: "block" }}>
                Never anyone else's: not a voice from a film, a game, a video or a recording someone sent you.
              </span>
            </span>
          </label>

          <ClipField
            what="The voice"
            hint={`${CUSTOM_VOICE_SAMPLE_SECONDS.least} to ${CUSTOM_VOICE_SAMPLE_SECONDS.most} seconds of them speaking plainly, with no music or other voices behind. Reading a paragraph aloud does well.`}
            least={CUSTOM_VOICE_SAMPLE_SECONDS.least}
            most={CUSTOM_VOICE_SAMPLE_SECONDS.most}
            clip={sample}
            onClip={setSample}
          />

          <div className="field" role="group" aria-label="What is said to agree">
            <span className="field-label">The agreement</span>
            <span className="field-hint">The same person says exactly this, in the same room and into the same microphone:</span>
            <blockquote className="custom-voice-consent">{CUSTOM_VOICE_CONSENT}</blockquote>
          </div>
          <ClipField what="The agreement" hint="A recording of that one sentence, said by the same person." least={2} most={CUSTOM_VOICE_SAMPLE_SECONDS.most} clip={consent} onClip={setConsent} />

          <Field label="Name" hint="What you will pick it by.">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={CUSTOM_VOICE_NAME_MAX} autoComplete="off" />
          </Field>
          <p className="fine">
            Both recordings go from this PC to Google and nowhere else. Cerberus keeps neither: they are gone when this is closed, so a voice that is lost has to be recorded again. Google
            does not offer this in every country or state, and says so when it refuses.
          </p>
          {note && <Notice kind="info">{note}</Notice>}
          {error && <Notice>{error}</Notice>}
        </form>
      )}
    </Modal>
  );
}

/** One recording: made here with the microphone, or chosen as a sound file. Held in memory only. */
function ClipField({ what, hint, least, most, clip, onClip }: { what: string; hint: string; least: number; most: number; clip: Clip | null; onClip: (clip: Clip | null) => void }) {
  const [recording, setRecording] = useState<Recording | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const live = useRef<Recording | null>(null);

  const url = useMemo(() => (clip ? URL.createObjectURL(new Blob([clip.bytes as Uint8Array<ArrayBuffer>], { type: "audio/wav" })) : null), [clip]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  // A recording still going when the form is closed is thrown away, and the microphone let go.
  useEffect(() => () => live.current?.cancel(), []);

  const take = useCallback(
    async (sound: Blob): Promise<void> => {
      setWorking(true);
      setError(null);
      try {
        const next = await clipOf(sound);
        if (next.seconds < least) throw new Error(`That lasts ${Math.round(next.seconds)} seconds. It should last at least ${least}.`);
        if (next.seconds > most + 0.5) throw new Error(`That lasts ${Math.round(next.seconds)} seconds. It should last no more than ${most}.`);
        onClip(next);
      } catch (err) {
        onClip(null);
        setError(err instanceof Error ? err.message : "That could not be used.");
      } finally {
        setWorking(false);
      }
    },
    [least, most, onClip],
  );

  const stop = useCallback((): void => {
    const going = live.current;
    if (!going) return;
    live.current = null;
    setRecording(null);
    void going.stop().then(take);
  }, [take]);

  // The seconds are counted while it records, and it stops by itself at the most a recording may last.
  useEffect(() => {
    if (!recording) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      const seconds = (Date.now() - started) / 1000;
      setElapsed(seconds);
      if (seconds >= most) stop();
    }, 200);
    return () => window.clearInterval(timer);
  }, [recording, most, stop]);

  async function record(): Promise<void> {
    setError(null);
    onClip(null);
    try {
      const going = await startRecording();
      live.current = going;
      setElapsed(0);
      setRecording(going);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recording could not start.");
    }
  }

  return (
    <div className="field" role="group" aria-label={`${what}: the recording`} data-clip={clip ? "taken" : recording ? "recording" : "empty"}>
      <span className="field-label">{what}: the recording</span>
      <span className="field-hint">{hint}</span>
      <div className="row">
        {recording ? (
          <Button small look="primary" onClick={stop}>
            Stop ({Math.floor(elapsed)} s)
          </Button>
        ) : (
          <Button small onClick={() => void record()} disabled={working}>
            {clip ? "Record it again" : "Record"}
          </Button>
        )}
        <Button small onClick={() => chooser.current?.click()} disabled={working || recording !== null}>
          Choose a sound file
        </Button>
        <input
          ref={chooser}
          type="file"
          accept="audio/*"
          hidden
          aria-label={`${what}: a sound file`}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void take(file);
          }}
        />
        {working && <span className="muted">Making it ready…</span>}
        {clip && !working && <span className="muted">{Math.round(clip.seconds)} seconds</span>}
      </div>
      {url && <audio controls src={url} aria-label={`${what}: what was recorded`} />}
      {error && <Notice>{error}</Notice>}
    </div>
  );
}
