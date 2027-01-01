// Every request Sibyl's page makes, and the word that goes round when
// something of hers reached the world, so that a page beside her shows it.

import type { SibylEdit, SibylUndone, SibylView } from "../../shared/sibyl.ts";
import { request } from "../api.ts";

const at = (worldId: string): string => `/api/worlds/${encodeURIComponent(worldId)}/sibyl`;

export const sibylApi = {
  view: (worldId: string) => request<SibylView>("GET", at(worldId)),
  ask: (worldId: string, text: string) => request<SibylView>("POST", `${at(worldId)}/ask`, { text }),
  again: (worldId: string) => request<SibylView>("POST", `${at(worldId)}/again`, {}),
  stop: (worldId: string) => request<SibylView>("POST", `${at(worldId)}/stop`, {}),
  clear: (worldId: string) => request<SibylView>("POST", `${at(worldId)}/clear`, {}),
  edit: (worldId: string, card: string, edit: SibylEdit) => request<SibylView>("PATCH", `${at(worldId)}/cards/${card}`, edit),
  pass: (worldId: string, cards: string[], back = false) => request<SibylView>("POST", `${at(worldId)}/pass`, { cards, back }),
  keep: (worldId: string, cards: { id: string; stamp: string }[]) => request<SibylView>("POST", `${at(worldId)}/keep`, { cards }),
  undo: (worldId: string, lot: number, changed: "ask" | "back" | "leave" = "ask") => request<SibylUndone>("POST", `${at(worldId)}/undo`, { lot, changed }),
};

const CHANGED = "cerberus-sibyl-changed";

export function sibylChanged(): void {
  window.dispatchEvent(new Event(CHANGED));
}

export function onSibylChanged(fn: () => void): () => void {
  window.addEventListener(CHANGED, fn);
  return () => window.removeEventListener(CHANGED, fn);
}
