// Every request made to bring a SillyTavern chat in, in one place.

import type { ChatBrought, ChatChoices, ChatLook, OldLinesView } from "../../shared/stchat.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { request } from "../api.ts";

const at = (worldId: string): string => `/api/worlds/${encodeURIComponent(worldId)}/chats`;

export const chatApi = {
  /** What a chat file holds. Nothing is brought in. */
  look: (worldId: string, file: File, hidden = false) => request<ChatLook>("POST", `${at(worldId)}/look?name=${encodeURIComponent(file.name)}${hidden ? "&hidden=1" : ""}`, file),
  /** The same file again, with what was chosen: it becomes a story. */
  bringIn: (worldId: string, file: File, choices: ChatChoices) =>
    request<{ brought: ChatBrought; world: WorldDetail }>("POST", `${at(worldId)}?choices=${encodeURIComponent(JSON.stringify(choices))}`, file),
  oldLines: (worldId: string) => request<OldLinesView>("GET", `${at(worldId)}/old-lines`),
  read: (worldId: string, storyId: number) => request<OldLinesView>("POST", `${at(worldId)}/old-lines/${storyId}/read`),
  stop: (worldId: string, storyId: number) => request<OldLinesView>("POST", `${at(worldId)}/old-lines/${storyId}/stop`),
};
