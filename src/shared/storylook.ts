// How a story is drawn. One choice for this copy of Cerberus, on every device.

/**
 * "rows" and "cards" are the Doom Scroll: people in their own colours, buttons
 * under the newest reply, and a box to write in that stays at the bottom.
 * "words" is only the words: no colour but Evil's and Chaos's, and no box.
 */
export const CHAT_LOOKS = ["rows", "cards", "words"] as const;
export type ChatLook = (typeof CHAT_LOOKS)[number];

/** What the page calls each of them. */
export const CHAT_LOOK_NAMES: Record<ChatLook, string> = { rows: "Doom Scroll, in rows", cards: "Doom Scroll, in cards", words: "Only the words" };

/** What moves behind a story. "none" is the page's own plain ground. */
export const SCENES = ["none", "dungeon"] as const;
export type SceneName = (typeof SCENES)[number];
/** What the page calls each of them. */
export const SCENE_NAMES: Record<SceneName, string> = { none: "Nothing", dungeon: "Dungeon" };

export interface StoryLook {
  chat: ChatLook;
  /** Whether the Doom Scroll shows who is in the scene: a column beside the story, or a row of faces over the box on a narrow screen. */
  cast: boolean;
  /** The moving scene behind the words, which then stand on a dark panel it shows through. */
  scene: SceneName;
}

export const STORY_LOOK: StoryLook = { chat: "rows", cast: true, scene: "none" };

/** A story look out of whatever was kept: anything that is not one is the one it starts with. */
export function cleanStoryLook(raw: unknown): StoryLook {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<Record<keyof StoryLook, unknown>>;
  return {
    chat: CHAT_LOOKS.find((c) => c === r.chat) ?? STORY_LOOK.chat,
    cast: typeof r.cast === "boolean" ? r.cast : STORY_LOOK.cast,
    scene: SCENES.find((s) => s === r.scene) ?? STORY_LOOK.scene,
  };
}

/** Whether people are drawn in colour: their words, and their pictures. */
export const inColour = (look: StoryLook): boolean => look.chat !== "words";
