// How voices stand (on or off, which services, the Narrator's voice), asked
// for once and shared by every part of the page that needs to know.

import { useEffect, useSyncExternalStore } from "react";
import type { VoiceOption, VoicesView } from "../../shared/voice.ts";
import { voiceApi } from "./api.ts";

let view: VoicesView | null = null;
let asked = false;
const listeners = new Set<() => void>();
/** The voices each service offers, kept for this visit. Forgotten whenever the services change. */
const offered = new Map<number, Promise<VoiceOption[]>>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Takes what the server just answered as how voices stand now. */
export function setVoices(next: VoicesView): void {
  view = next;
  offered.clear();
  for (const listener of listeners) listener();
}

export function refreshVoices(): Promise<void> {
  return voiceApi
    .view()
    .then(setVoices)
    .catch(() => {
      // Not answered, perhaps not signed in yet. The next screen that wants to know asks again.
      asked = false;
    });
}

/** How voices stand, or null while that is still on its way. */
export function useVoices(): VoicesView | null {
  const now = useSyncExternalStore(subscribe, () => view);
  useEffect(() => {
    if (asked) return;
    asked = true;
    void refreshVoices();
  }, []);
  return now;
}

/** How often each service's voices have changed in this visit, so a list on screen knows to ask again. */
const changed = new Map<number, number>();

/** A voice was made or deleted on this service: what it offers is asked for afresh by whoever shows it. */
export function voicesChanged(serviceId: number): void {
  offered.delete(serviceId);
  changed.set(serviceId, (changed.get(serviceId) ?? 0) + 1);
  for (const listener of listeners) listener();
}

/** A number that goes up each time a service's voices change. */
export function useVoicesChanged(serviceId: number | null): number {
  return useSyncExternalStore(subscribe, () => (serviceId === null ? 0 : (changed.get(serviceId) ?? 0)));
}

/** The voices one service offers. Asked for once a visit. */
export function voicesOf(serviceId: number): Promise<VoiceOption[]> {
  let job = offered.get(serviceId);
  if (!job) {
    job = voiceApi.options(serviceId).then((r) => r.voices);
    offered.set(serviceId, job);
    job.catch(() => {
      if (offered.get(serviceId) === job) offered.delete(serviceId);
    });
  }
  return job;
}
