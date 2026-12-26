// What a world is made of, in the graph: the kinds of thing there are, what is
// written on each, and the kinds of link between them.
//
// The first thing written on each kind is what it is known by. Everything else
// has something it starts as, which is what a thing made without it is given.
//
// To add a kind, a property or a link, add it here. A world saved before it was
// there is given it when it is next opened (graphworld.ts). Nothing here is
// ever renamed or taken away: an older world still has it.

export interface Column {
  type: "INT64" | "STRING" | "DOUBLE";
  start: string | number | null;
}

/** A number that is always there. */
const n = (start = 0): Column => ({ type: "INT64", start });
/** The number of another thing, or nothing. */
const of = (): Column => ({ type: "INT64", start: null });
const text = (start = ""): Column => ({ type: "STRING", start });
/** Words, or nothing at all. */
const maybe = (): Column => ({ type: "STRING", start: null });
const money = (): Column => ({ type: "DOUBLE", start: null });

export const NODES = {
  /** The world's own settings, a line each. */
  Meta: { key: text(), value: text() },

  Person: {
    id: n(),
    name: text(),
    role: text("cast"),
    summary: text(),
    look: text(),
    voice: text(),
    sample_lines: text(),
    want: text(),
    refuses: text(),
    notes: text(),
    private_notes: text(),
    /** The stamp of their picture, or empty. The picture itself is a PersonPicture of the same number. */
    picture: text(),
    created_at: text(),
  },
  /** Known by the number of the person. Kept apart so that reading people never reads pictures. */
  PersonPicture: { id: n(), mime: text(), bytes: text() },
  Place: { id: n(), name: text(), description: text(), area: text(), created_at: text() },

  Story: { id: n(), title: text(), player_id: n(), opening: text(), created_at: text(), last_played_at: maybe(), sealed: n() },
  Scene: { id: n(), story_id: n(), seq: n(), place: text(), story_time: text(), weather: text(), status: text("open"), started_at: text(), ended_at: maybe() },
  Turn: { id: n(), story_id: n(), scene_id: n(), kind: text(), note: text(), created_at: text(), undone_at: maybe() },
  Message: {
    id: n(),
    story_id: n(),
    scene_id: n(),
    turn_id: of(),
    role: text(),
    kind: maybe(),
    text: text(),
    data: maybe(),
    active_variant_id: of(),
    created_at: text(),
    undone_at: maybe(),
  },
  Variant: {
    id: n(),
    message_id: n(),
    text: text(),
    status: text(),
    edited: n(),
    connection_name: text(),
    model: text(),
    stop_reason: text(),
    usage: maybe(),
    timing: maybe(),
    cost_usd: money(),
    failure: maybe(),
    prompt: maybe(),
    created_at: text(),
  },
  ScenePicture: {
    id: n(),
    story_id: n(),
    message_id: n(),
    variant_id: n(),
    shown: n(),
    words: text(),
    way: text(),
    width: n(),
    height: n(),
    bytes: text(),
    made_at: text(),
  },

  NoteRun: {
    id: n(),
    story_id: n(),
    kind: text(),
    turn_id: of(),
    message_id: of(),
    variant_id: of(),
    scene_id: of(),
    status: text(),
    connection_name: text(),
    model: text(),
    usage: maybe(),
    cost_usd: money(),
    failure: maybe(),
    rejected: maybe(),
    superseded_at: maybe(),
    created_at: text(),
    finished_at: maybe(),
  },
  Fact: {
    id: n(),
    story_id: of(),
    scene_id: of(),
    run_id: of(),
    message_id: of(),
    text: text(),
    about: text("[]"),
    quote: text(),
    since: text(),
    pinned: n(),
    origin: text(),
    edited: n(),
    original_text: maybe(),
    removed_at: maybe(),
    created_at: text(),
    found_by: text("[]"),
    said_by: of(),
    quest: text(),
    quest_of: of(),
  },
  Ending: { id: n(), fact_id: n(), run_id: of(), message_id: of(), until: text(), reason: text(), quote: text(), origin: text(), removed_at: maybe(), created_at: text() },
  /** Known by the number of the scene. */
  SceneNote: { id: n(), run_id: of(), text: text(), edited: n(), created_at: text(), updated_at: text() },
  /** Known by the number of the note. */
  FactMeaning: { id: n(), made_by: text(), of_text: text(), numbers: text() },

  /** Conditions, phases, what was said and what was true, and anything sealed. See rulesdb.ts. */
  Entry: {
    id: n(),
    kind: text(),
    person_id: of(),
    story_id: of(),
    ref_id: of(),
    turn_id: of(),
    run_id: of(),
    sealed: n(),
    body: text("{}"),
    removed_at: maybe(),
    created_at: text(),
  },

  LoreBook: {
    id: n(),
    name: text(),
    about: text(),
    enabled: n(1),
    origin: text("cerberus"),
    original: maybe(),
    report: maybe(),
    sort: n(),
    next_uid: n(),
    /** 1 when it is in use for the whole world. */
    for_world: n(),
    created_at: text(),
    updated_at: text(),
  },
  LoreEntry: {
    id: n(),
    book_id: n(),
    uid: n(),
    sort: n(),
    title: text(),
    content: text(),
    enabled: n(1),
    body: text("{}"),
    original: maybe(),
    created_at: text(),
    updated_at: text(),
  },
  LoreTold: { id: n(), story_id: n(), turn_id: n(), entry_id: n(), at_count: n(), how: text(), tokens: n() },
  LoreSince: { id: n(), entry_id: n(), text: text(), since: text(), fact_id: of(), created_at: text() },
  /** Known by the number of the entry. */
  LoreMeaning: { id: n(), made_by: text(), of_text: text(), numbers: text() },
} as const satisfies Record<string, Record<string, Column>>;

export type Label = keyof typeof NODES;

interface Link {
  between: readonly [Label, Label];
  columns: Record<string, Column>;
}

export const LINKS = {
  /** A person is in a scene. `ord` is the order they came to be in scenes. */
  IN_SCENE: { between: ["Person", "Scene"], columns: { ord: n(), present: n(1), state: text() } },
  /** Who a note is about. */
  ABOUT: { between: ["Fact", "Person"], columns: {} },
  /** Who knew it from the first. */
  KNOWS: { between: ["Person", "Fact"], columns: {} },
  /** Someone finding out later what was already on record. */
  LEARNED: { between: ["Person", "Fact"], columns: { ord: n(), run_id: of(), message_id: of(), quote: text(), created_at: text() } },
  /** A lorebook is kept for a story, or for whenever a person is in the scene. */
  FOR_STORY: { between: ["LoreBook", "Story"], columns: {} },
  FOR_PERSON: { between: ["LoreBook", "Person"], columns: {} },
} as const satisfies Record<string, Link>;

export type LinkLabel = keyof typeof LINKS;
