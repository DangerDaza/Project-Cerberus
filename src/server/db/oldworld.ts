// How a world was kept before the graph: one SQLite file. Nothing is saved this
// way any more. It is here so that such a file, a world from an earlier
// Cerberus or a backup of one, can still be read and brought over (moveover.ts).

import type { Label, LinkLabel } from "./graphschema.ts";
import type { Migration } from "./sqlite.ts";

const RULES_MIGRATION = `
  CREATE TABLE entries (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    person_id INTEGER REFERENCES people(id),
    story_id INTEGER REFERENCES stories(id),
    ref_id INTEGER REFERENCES entries(id),
    turn_id INTEGER REFERENCES turns(id),
    run_id INTEGER REFERENCES note_runs(id),
    sealed INTEGER NOT NULL DEFAULT 0,
    body TEXT NOT NULL DEFAULT '{}',
    removed_at TEXT,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX entries_kind ON entries (kind, person_id);
  CREATE INDEX entries_ref ON entries (ref_id);
  CREATE INDEX entries_turn ON entries (turn_id);

  -- An entry counts while it has not been taken away and the reply that
  -- caused it still stands.
  CREATE VIEW live_entries AS
    SELECT e.id FROM entries e
    LEFT JOIN turns t ON t.id = e.turn_id
    WHERE e.removed_at IS NULL
      AND (e.turn_id IS NULL OR t.undone_at IS NULL)
      AND (e.run_id IS NULL OR e.run_id IN (SELECT id FROM live_runs));
`;

export const WORLD_MIGRATIONS: Migration[] = [
  {
    up: `
      CREATE TABLE meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      ) STRICT;

      CREATE TABLE people (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'cast' CHECK (role IN ('player','cast')),
        summary TEXT NOT NULL DEFAULT '',
        look TEXT NOT NULL DEFAULT '',
        voice TEXT NOT NULL DEFAULT '',
        sample_lines TEXT NOT NULL DEFAULT '',
        want TEXT NOT NULL DEFAULT '',
        refuses TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        private_notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE places (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE stories (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL,
        player_id INTEGER NOT NULL REFERENCES people(id),
        opening TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        last_played_at TEXT
      ) STRICT;

      CREATE TABLE scenes (
        id INTEGER PRIMARY KEY,
        story_id INTEGER NOT NULL REFERENCES stories(id),
        seq INTEGER NOT NULL,
        place TEXT NOT NULL DEFAULT '',
        story_time TEXT NOT NULL DEFAULT '',
        weather TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','ended','undone')),
        started_at TEXT NOT NULL,
        ended_at TEXT
      ) STRICT;

      CREATE TABLE scene_cast (
        scene_id INTEGER NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
        person_id INTEGER NOT NULL REFERENCES people(id),
        present INTEGER NOT NULL DEFAULT 1,
        state TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (scene_id, person_id)
      ) STRICT;

      CREATE TABLE turns (
        id INTEGER PRIMARY KEY,
        story_id INTEGER NOT NULL REFERENCES stories(id),
        scene_id INTEGER NOT NULL REFERENCES scenes(id),
        kind TEXT NOT NULL CHECK (kind IN ('opening','send','continue')),
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        undone_at TEXT
      ) STRICT;

      CREATE TABLE messages (
        id INTEGER PRIMARY KEY,
        story_id INTEGER NOT NULL REFERENCES stories(id),
        scene_id INTEGER NOT NULL REFERENCES scenes(id),
        turn_id INTEGER REFERENCES turns(id),
        role TEXT NOT NULL CHECK (role IN ('player','narrator','event')),
        kind TEXT CHECK (kind IN ('scene','cast','dice')),
        text TEXT NOT NULL DEFAULT '',
        data TEXT,
        active_variant_id INTEGER,
        created_at TEXT NOT NULL,
        undone_at TEXT
      ) STRICT;
      CREATE INDEX messages_story ON messages (story_id, id);

      CREATE TABLE variants (
        id INTEGER PRIMARY KEY,
        message_id INTEGER NOT NULL REFERENCES messages(id),
        text TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL CHECK (status IN ('writing','done','stopped','failed')),
        edited INTEGER NOT NULL DEFAULT 0,
        connection_name TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT '',
        stop_reason TEXT NOT NULL DEFAULT '',
        usage TEXT,
        timing TEXT,
        cost_usd REAL,
        failure TEXT,
        prompt TEXT,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX variants_message ON variants (message_id, id);
    `,
  },
  {
    // Step 2: what the world remembers. See memorydb.ts.
    up: `
      CREATE TABLE note_runs (
        id INTEGER PRIMARY KEY,
        story_id INTEGER NOT NULL REFERENCES stories(id),
        kind TEXT NOT NULL CHECK (kind IN ('reply','scene')),
        turn_id INTEGER REFERENCES turns(id),
        message_id INTEGER REFERENCES messages(id),
        variant_id INTEGER REFERENCES variants(id),
        scene_id INTEGER REFERENCES scenes(id),
        status TEXT NOT NULL CHECK (status IN ('writing','done','failed')),
        connection_name TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT '',
        usage TEXT,
        cost_usd REAL,
        failure TEXT,
        rejected TEXT,
        superseded_at TEXT,
        created_at TEXT NOT NULL,
        finished_at TEXT
      ) STRICT;
      CREATE INDEX note_runs_turn ON note_runs (turn_id);

      CREATE TABLE facts (
        id INTEGER PRIMARY KEY,
        story_id INTEGER REFERENCES stories(id),
        scene_id INTEGER REFERENCES scenes(id),
        run_id INTEGER REFERENCES note_runs(id),
        message_id INTEGER REFERENCES messages(id),
        text TEXT NOT NULL,
        about TEXT NOT NULL DEFAULT '[]',
        quote TEXT NOT NULL DEFAULT '',
        since TEXT NOT NULL DEFAULT '',
        pinned INTEGER NOT NULL DEFAULT 0,
        origin TEXT NOT NULL CHECK (origin IN ('notes','player')),
        edited INTEGER NOT NULL DEFAULT 0,
        original_text TEXT,
        removed_at TEXT,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX facts_story ON facts (story_id, id);
      CREATE INDEX facts_run ON facts (run_id);

      CREATE TABLE fact_people (
        fact_id INTEGER NOT NULL REFERENCES facts(id) ON DELETE CASCADE,
        person_id INTEGER NOT NULL REFERENCES people(id),
        PRIMARY KEY (fact_id, person_id)
      ) STRICT;

      CREATE TABLE fact_knowers (
        fact_id INTEGER NOT NULL REFERENCES facts(id) ON DELETE CASCADE,
        person_id INTEGER NOT NULL REFERENCES people(id),
        PRIMARY KEY (fact_id, person_id)
      ) STRICT;

      -- Someone finding out later what was already on record.
      CREATE TABLE fact_learned (
        id INTEGER PRIMARY KEY,
        fact_id INTEGER NOT NULL REFERENCES facts(id) ON DELETE CASCADE,
        person_id INTEGER NOT NULL REFERENCES people(id),
        run_id INTEGER REFERENCES note_runs(id),
        message_id INTEGER REFERENCES messages(id),
        quote TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX fact_learned_fact ON fact_learned (fact_id);

      CREATE TABLE fact_endings (
        id INTEGER PRIMARY KEY,
        fact_id INTEGER NOT NULL REFERENCES facts(id) ON DELETE CASCADE,
        run_id INTEGER REFERENCES note_runs(id),
        message_id INTEGER REFERENCES messages(id),
        until TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL DEFAULT '',
        quote TEXT NOT NULL DEFAULT '',
        origin TEXT NOT NULL CHECK (origin IN ('notes','player')),
        removed_at TEXT,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX fact_endings_fact ON fact_endings (fact_id);

      CREATE TABLE scene_notes (
        scene_id INTEGER PRIMARY KEY REFERENCES scenes(id),
        run_id INTEGER REFERENCES note_runs(id),
        text TEXT NOT NULL DEFAULT '',
        edited INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;

      -- A run's notes count only while the reply they were read from stands:
      -- not undone, not swapped for another version, not taken again since.
      CREATE VIEW live_runs AS
        SELECT r.id FROM note_runs r
        LEFT JOIN turns t ON t.id = r.turn_id
        LEFT JOIN messages m ON m.id = r.message_id
        WHERE r.status = 'done'
          AND r.superseded_at IS NULL
          AND (r.turn_id IS NULL OR t.undone_at IS NULL)
          AND (r.message_id IS NULL OR (m.undone_at IS NULL AND m.active_variant_id IS r.variant_id));
    `,
  },
  {
    // Words a note is also found by, beyond its own. See recall.ts.
    // This one came with step 2 and worlds saved by step 2 have had it, so it
    // stays ahead of everything step 3 adds.
    up: `
      ALTER TABLE facts ADD COLUMN found_by TEXT NOT NULL DEFAULT '[]';
    `,
  },
  {
    // Step 3: people with rules. See RULES_MIGRATION above.
    up: RULES_MIGRATION,
  },
  {
    // Who said it, for a note that rests on one person's word. See notetaker.ts.
    up: `
      ALTER TABLE facts ADD COLUMN said_by INTEGER REFERENCES people(id);
    `,
  },
  {
    // Step 3b: quests. A quest is a note that is a debt, a promise or a goal,
    // and a later note about the same one points back at the first. See quests.ts.
    up: `
      ALTER TABLE facts ADD COLUMN quest TEXT NOT NULL DEFAULT '';
      ALTER TABLE facts ADD COLUMN quest_of INTEGER REFERENCES facts(id);
    `,
  },
  {
    // Step 5: the world moves. A place says which part of the world it is in,
    // so the app can tell what is close by. A story can be sealed: it is
    // played by the app, and nobody may read it until it is opened. What has
    // happened, plots and big changes are entries in the rules store. See
    // happenings.ts, plots.ts and second.ts.
    up: `
      ALTER TABLE places ADD COLUMN area TEXT NOT NULL DEFAULT '';
      ALTER TABLE stories ADD COLUMN sealed INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    // Step 7: a person can have a picture, shown beside what they say. It has
    // a table of its own so that reading people never reads pictures.
    up: `
      CREATE TABLE person_pictures (
        person_id INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
        mime TEXT NOT NULL,
        bytes BLOB NOT NULL,
        stamp TEXT NOT NULL
      );
    `,
  },
];

/** The upgrades a world file goes through, in order. Tests use it to build the file an older Cerberus wrote. */

/** Where each table of an old world goes. A column not named here keeps its name. */
export interface OldTable {
  to: { thing: Label } | { link: LinkLabel; from: string; to: string };
  /** The name it has in the graph, or null for one the graph has no need of. */
  names?: Record<string, string | null>;
  /** The graph keeps the order in which its rows were made. */
  ord?: boolean;
}

export const OLD_TABLES: Record<string, OldTable> = {
  meta: { to: { thing: "Meta" } },
  people: { to: { thing: "Person" } },
  // The stamp goes to the person themselves: see peopleStamps in moveover.ts.
  person_pictures: { to: { thing: "PersonPicture" }, names: { person_id: "id", stamp: null } },
  places: { to: { thing: "Place" } },
  stories: { to: { thing: "Story" } },
  scenes: { to: { thing: "Scene" } },
  scene_cast: { to: { link: "IN_SCENE", from: "person_id", to: "scene_id" }, ord: true },
  turns: { to: { thing: "Turn" } },
  messages: { to: { thing: "Message" } },
  variants: { to: { thing: "Variant" } },
  note_runs: { to: { thing: "NoteRun" } },
  facts: { to: { thing: "Fact" } },
  fact_people: { to: { link: "ABOUT", from: "fact_id", to: "person_id" } },
  fact_knowers: { to: { link: "KNOWS", from: "person_id", to: "fact_id" } },
  fact_learned: { to: { link: "LEARNED", from: "person_id", to: "fact_id" }, names: { id: "ord" } },
  fact_endings: { to: { thing: "Ending" } },
  scene_notes: { to: { thing: "SceneNote" }, names: { scene_id: "id" } },
  entries: { to: { thing: "Entry" } },
  // These were made in a world the first time they were needed, so many worlds have none.
  fact_meaning: { to: { thing: "FactMeaning" }, names: { fact_id: "id" } },
  lore_books: { to: { thing: "LoreBook" } },
  lore_entries: { to: { thing: "LoreEntry" } },
  lore_told: { to: { thing: "LoreTold" } },
  lore_since: { to: { thing: "LoreSince" } },
  lore_meaning: { to: { thing: "LoreMeaning" }, names: { entry_id: "id" } },
  scene_pictures: { to: { thing: "ScenePicture" } },
};
/** One table that became three kinds of link, by its column `kind`. Also read in moveover.ts. */
export const OLD_LORE_LINKS = "lore_links";
