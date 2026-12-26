// Picking a voice: which voice service, which of its voices, and "Hear it".
// Used for the Narrator in Settings and for each person on their own page.

import { useEffect, useState, useSyncExternalStore } from "react";
import type { VoiceOption, VoicePick, VoiceServiceInfo } from "../../shared/voice.ts";
import { messageOf } from "../api.ts";
import { Button, Field, Notice } from "../ui.tsx";
import { voiceApi } from "./api.ts";
import { reader, sampleKey } from "./player.ts";
import { useVoices, useVoicesChanged, voicesOf } from "./store.ts";

const optionOf = (o: VoiceOption) => (
  <option key={o.id} value={o.id}>
    {o.about ? `${o.name}, ${o.about.toLowerCase()}` : o.name}
  </option>
);

export function VoicePicker({
  services,
  pick,
  onPick,
  none,
  speed,
}: {
  services: readonly VoiceServiceInfo[];
  pick: VoicePick | null;
  onPick: (pick: VoicePick | null) => void;
  /** What the choice of no voice says. */
  none: string;
  speed: number;
}) {
  // The service being looked through. It can be chosen before any voice of it is.
  const [serviceId, setServiceId] = useState<number | null>(pick?.service ?? null);
  const [options, setOptions] = useState<VoiceOption[] | null>(null);
  const [typed, setTyped] = useState(pick?.voice ?? "");
  const [error, setError] = useState<string | null>(null);
  const picked = pick?.service ?? null;
  const pickedVoice = pick?.voice ?? "";
  useEffect(() => {
    setServiceId(picked);
    setTyped(pickedVoice);
  }, [picked, pickedVoice]);

  const service = services.find((s) => s.id === serviceId);
  const gone = serviceId !== null && !service;
  const serviceThere = service !== undefined;
  // Goes up when a custom voice is made or deleted on this service, so the list is asked for again.
  const changed = useVoicesChanged(serviceId);
  useEffect(() => {
    setOptions(null);
    setError(null);
    if (serviceId === null || !serviceThere) return;
    let wanted = true;
    voicesOf(serviceId)
      .then((list) => {
        if (wanted) setOptions(list);
      })
      .catch((err: unknown) => {
        if (!wanted) return;
        setOptions([]);
        setError(messageOf(err));
      });
    return () => {
      wanted = false;
    };
  }, [serviceId, serviceThere, changed]);

  const hearing = useSyncExternalStore(reader.subscribe, () => {
    const r = reader.now();
    return pick !== null && r.what === "sample" && r.sample === sampleKey(pick);
  });
  const mine = pick !== null && pick.service === serviceId ? pick : null;

  return (
    <div className="voice-pick">
      <div className="form-two">
        <Field label="Read by">
          <select
            value={serviceId ?? ""}
            onChange={(e) => {
              const next = e.target.value === "" ? null : Number(e.target.value);
              setServiceId(next);
              setTyped("");
              // Choosing "no voice" takes the voice away. Choosing a service waits for one of its voices.
              if (next === null && pick !== null) onPick(null);
            }}
          >
            <option value="">{none}</option>
            {gone && <option value={serviceId}>A voice service that is gone</option>}
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        {service && options !== null && options.length > 0 && (
          <Field label="Voice">
            <select
              value={mine?.voice ?? ""}
              onChange={(e) => {
                const chosen = options.find((o) => o.id === e.target.value);
                if (chosen) onPick({ service: service.id, voice: chosen.id, label: chosen.name });
              }}
            >
              <option value="">Choose a voice</option>
              {mine && !options.some((o) => o.id === mine.voice) && <option value={mine.voice}>{mine.label}</option>}
              {options.some((o) => o.custom) ? (
                <>
                  {/* The voices the person made themselves come first, under a heading of their own. */}
                  <optgroup label="Your custom voices">{options.filter((o) => o.custom).map(optionOf)}</optgroup>
                  <optgroup label="The voices that come with it">{options.filter((o) => !o.custom).map(optionOf)}</optgroup>
                </>
              ) : (
                options.map(optionOf)
              )}
            </select>
          </Field>
        )}
        {service && options !== null && options.length === 0 && (
          <Field label="Voice" hint="This service keeps no list of voices. Type the voice's name exactly as the service knows it.">
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onBlur={() => {
                const voice = typed.trim();
                if (voice && voice !== mine?.voice) onPick({ service: service.id, voice, label: voice });
              }}
              maxLength={200}
              spellCheck={false}
              autoComplete="off"
            />
          </Field>
        )}
        {service && options === null && <p className="muted">Asking {service.name} for its voices…</p>}
      </div>
      {gone && <p className="muted">This voice was on a voice service that is no longer set up, so the Narrator's voice is used in its place.</p>}
      {mine && service && (
        <div className="row">
          <Button
            small
            onClick={() => {
              if (hearing) reader.stop();
              else reader.hear(mine, speed);
            }}
          >
            {hearing ? "Stop" : "Hear it"}
          </Button>
        </div>
      )}
      {error && <Notice>{error}</Notice>}
    </div>
  );
}

/**
 * A person's own voice, on their page. It is saved the moment it is picked,
 * apart from the rest of the page. It is not there until a voice service is set up.
 */
export function PersonVoiceField({ worldId, personId }: { worldId: string; personId: number }) {
  const voices = useVoices();
  const [mine, setMine] = useState<VoicePick | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const any = (voices?.services.length ?? 0) > 0;

  useEffect(() => {
    if (!any) return;
    let wanted = true;
    voiceApi
      .personVoices(worldId)
      .then((r) => {
        if (wanted) setMine(r.voices[String(personId)] ?? null);
      })
      .catch(() => {
        if (wanted) setMine(null);
      });
    return () => {
      wanted = false;
    };
  }, [any, worldId, personId]);

  if (!voices || !any || mine === undefined) return null;

  return (
    <div className="field" role="group" aria-label="Voice when read aloud">
      <span className="field-label">Voice when read aloud</span>
      <VoicePicker
        services={voices.services}
        pick={mine}
        none="The Narrator's voice"
        speed={voices.job.speed}
        onPick={(pick) => {
          const before = mine;
          setMine(pick);
          setError(null);
          voiceApi
            .setPersonVoice(worldId, personId, pick)
            .then((r) => setMine(r.voices[String(personId)] ?? null))
            .catch((err: unknown) => {
              setMine(before);
              setError(messageOf(err));
            });
        }}
      />
      <span className="field-hint">Their lines are read in this voice when a story is read aloud. It is saved as soon as you pick it.</span>
      {error && <Notice>{error}</Notice>}
    </div>
  );
}
