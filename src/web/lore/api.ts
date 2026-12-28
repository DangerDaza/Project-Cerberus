// Every request the Lorebooks page makes, in one place.

import type {
  LoreBook,
  LoreBookView,
  LoreEntry,
  LoreFields,
  LoreLink,
  LoreSettings,
  LoreSince,
  LoreTouch,
  LoreTry,
  LoreTryInput,
  LoreView,
} from "../../shared/lore.ts";
import { request } from "../api.ts";

const at = (worldId: string): string => `/api/worlds/${encodeURIComponent(worldId)}/lore`;

/** The list of books and the picked book, as they stand after a change. */
export interface Both {
  view: LoreView;
  book: LoreBookView;
}

export const loreApi = {
  view: (worldId: string) => request<LoreView>("GET", at(worldId)),
  setSettings: (worldId: string, change: Partial<LoreSettings>) => request<LoreView>("PUT", `${at(worldId)}/settings`, change),
  tryOut: (worldId: string, input: LoreTryInput) => request<LoreTry>("POST", `${at(worldId)}/try`, input),

  book: (worldId: string, bookId: number) => request<LoreBookView>("GET", `${at(worldId)}/books/${bookId}`),
  createBook: (worldId: string, input: { name: string; about: string; links: LoreLink[] }) => request<Both>("POST", `${at(worldId)}/books`, input),
  /** A SillyTavern lorebook, or a character card that carries one, sent as the file itself. */
  /** A lorebook file or a card. With a person named, the book that comes in is put to use for them. */
  importFile: (worldId: string, file: File, forPersonId?: number, forStory?: number | "new") =>
    request<Both>(
      "POST",
      `${at(worldId)}/import?name=${encodeURIComponent(file.name)}${forPersonId === undefined ? "" : `&person=${forPersonId}`}${forStory === undefined ? "" : `&story=${forStory}`}`,
      file,
    ),
  /** Exactly these books are set to the story. */
  setForStory: (worldId: string, storyId: number, bookIds: readonly number[]) => request<LoreView>("PUT", `${at(worldId)}/stories/${storyId}`, { bookIds }),
  changeBook: (worldId: string, bookId: number, change: { name?: string; about?: string; enabled?: boolean; links?: LoreLink[] }) =>
    request<Both>("PATCH", `${at(worldId)}/books/${bookId}`, change),
  deleteBook: (worldId: string, bookId: number) => request<LoreView>("DELETE", `${at(worldId)}/books/${bookId}`),
  exportUrl: (worldId: string, bookId: number): string => `${at(worldId)}/books/${bookId}/export`,
  copyBook: (worldId: string, bookId: number, toWorldId: string) =>
    request<{ worldId: string; worldName: string; bookId: number; name: string }>("POST", `${at(worldId)}/books/${bookId}/copy`, { worldId: toWorldId }),
  setAll: (worldId: string, bookId: number, enabled: boolean) => request<Both>("POST", `${at(worldId)}/books/${bookId}/all`, { enabled }),
  reorder: (worldId: string, bookId: number, ids: number[]) => request<LoreBookView>("POST", `${at(worldId)}/books/${bookId}/order`, { ids }),

  createEntry: (worldId: string, bookId: number, fields: Partial<LoreFields>) =>
    request<Both & { entry: LoreEntry }>("POST", `${at(worldId)}/books/${bookId}/entries`, fields),
  entryPath: (worldId: string, entryId: number): string => `${at(worldId)}/entries/${entryId}`,
  changeEntry: (worldId: string, entryId: number, change: Partial<LoreFields>) =>
    request<{ entry: LoreEntry; book: LoreBook }>("PATCH", `${at(worldId)}/entries/${entryId}`, change),
  deleteEntry: (worldId: string, entryId: number) => request<Both>("DELETE", `${at(worldId)}/entries/${entryId}`),
  copyEntry: (worldId: string, entryId: number) => request<Both & { entry: LoreEntry }>("POST", `${at(worldId)}/entries/${entryId}/copy`, {}),
  moveEntry: (worldId: string, entryId: number, bookId: number) => request<Both>("POST", `${at(worldId)}/entries/${entryId}/move`, { bookId }),
  touches: (worldId: string, entryId: number) => request<{ touches: LoreTouch[]; since: LoreSince[] }>("GET", `${at(worldId)}/entries/${entryId}/touches`),
  addSince: (worldId: string, entryId: number, line: { text?: string; since?: string; factId?: number }) =>
    request<{ since: LoreSince[] }>("POST", `${at(worldId)}/entries/${entryId}/since`, line),
  deleteSince: (worldId: string, sinceId: number) => request<{ since: LoreSince[] }>("DELETE", `${at(worldId)}/since/${sinceId}`),
};
