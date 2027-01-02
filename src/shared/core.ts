// Cerberus Core: the pieces that come with Cerberus and are on from the start.
//
// Each is a switch of its own, and one more turns them all off and puts them
// back as they were. Turning one off is allowed, and is said plainly first:
// what stops. The heads are not in here: they are a matter of taste and have
// switches of their own.

export const CORE_PIECES = [
  {
    id: "notes",
    name: "The story's memory",
    does: "Writes down what matters from each reply, so that a long story is not forgotten.",
    breaks: "Nothing new will be remembered. Once a scene is long past, the narrator won't know what happened in it. The world's clock, Relationships, Inventory and how people get on all rest too.",
  },
  {
    id: "tracker",
    name: "The world's clock and the scene",
    does: "Keeps the time, the place, the weather, and who is here and how they are.",
    breaks: "Story time will stop, and people won't know how long it has been. The place and who is here change only when you change them.",
  },
  {
    id: "links",
    name: "Relationships and Inventory",
    does: "Keeps who is tied to whom, to which places and groups, and who has what. Each has a switch of its own under Memory, and this one turns both.",
    breaks: "New ties between people, places and groups won't be kept, so somebody may not know their own sister's new husband. Nor will what anybody picks up or hands on. What is already kept stays.",
  },
  {
    id: "between",
    name: "How people get on",
    does: "Moves familiarity, trust and liking after each scene, and keeps grudges.",
    breaks: "Nobody will warm to you, go cold or hold a new grudge, and nobody will act like a stranger or a friend because of it.",
  },
  {
    id: "newcomers",
    name: "Made-up people",
    does: "Keeps someone the narrator invents as a person of the world.",
    breaks: "Someone the narrator makes up will be forgotten, and may come back as somebody else.",
  },
] as const;

export type CoreId = (typeof CORE_PIECES)[number]["id"];

export interface CoreView {
  on: Record<CoreId, boolean>;
  /** Whether the one switch for all of them is on: at least one piece is. */
  any: boolean;
}

export const isCoreId = (v: unknown): v is CoreId => CORE_PIECES.some((p) => p.id === v);
