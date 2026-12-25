// A SillyTavern chat, read and brought in as a story. Every chat here is made up.

import { afterEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import { CHAT_LIMITS, isTeller, plainName, playerText, readChatFile, replyText } from "../../src/shared/stchat.ts";
import type { ChatBrought, ChatChoices, ChatLook, ChatRead, OldLinesView } from "../../src/shared/stchat.ts";
import { createApp } from "../../src/server/app.ts";
import { bringChatIn, lookAtChat, oldLines } from "../../src/server/chatimport.ts";
import { STAND_INS_WITH_LINES, UNREAD_MARK, standInAccount, unreadSteps } from "../../src/server/memory/unread.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const header = { user_name: "Wren Abbot", character_name: "Marit Vos", create_date: "2026-11-02@19h40m12s", chat_metadata: {} };
const by = (name: string, isUser: boolean, mes: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({
  name,
  is_user: isUser,
  is_system: false,
  send_date: "November 2, 2026 7:41pm",
  mes,
  extra: {},
  ...more,
});
const theirs = (mes: string, more: Record<string, unknown> = {}) => by("Marit Vos", false, mes, more);
const mine = (mes: string, more: Record<string, unknown> = {}) => by("Wren Abbot", true, mes, more);
const file = (...records: unknown[]): string => `${records.map((r) => JSON.stringify(r)).join("\n")}\n`;
const read = (text: string): ChatRead => {
  const r = readChatFile(text);
  if (!r.ok) throw new Error(r.why);
  return r.chat;
};

/** A short chat: a greeting kept in three versions, two exchanges, a hidden line, and a last line never answered. */
const SHORT = file(
  header,
  theirs("The lamp is already lit when you come in.", { swipes: ["The door stands open.", "The lamp is already lit when you come in.", "Nobody answers your knock."], swipe_id: 1 }),
  mine("I shake the rain off my coat."),
  mine("Then I ask where the keeper is."),
  theirs('"Gone since Tuesday," she says.'),
  by("Wren Abbot", true, "/sys remember the bell", { is_system: true }),
  mine("I look at the bell."),
  theirs("The bell is green with age.", { swipes: ["The bell is green with age.", "The bell has no clapper."], swipe_id: 0 }),
  theirs("A gull lands on the sill."),
  mine("I wait."),
);

describe("reading a chat file", () => {
  it("reads whose chat it is, every line, and every version of a reply, with the one that was showing", () => {
    const chat = read(SHORT);
    expect(chat.playerName).toBe("Wren Abbot");
    expect(chat.characterName).toBe("Marit Vos");
    expect(chat.lines.map((l) => (l.mine ? "mine" : l.name))).toEqual(["Marit Vos", "mine", "mine", "Marit Vos", "mine", "Marit Vos", "Marit Vos", "mine"]);
    expect(chat.lines[0]).toMatchObject({ versions: ["The door stands open.", "The lamp is already lit when you come in.", "Nobody answers your knock."], showing: 1 });
    expect(chat.lines[5]).toMatchObject({ showing: 0 });
    // A line SillyTavern hides from the AI is left out, and counted.
    expect(chat.hidden).toBe(1);
  });

  it("goes by what was on the page where a line and its list of versions disagree, and keeps a list to its limit", () => {
    const chat = read(file(header, theirs("As it was edited.", { swipes: ["One.", "Two as first written."], swipe_id: 1 })));
    expect(chat.lines[0]!.versions).toEqual(["One.", "As it was edited."]);
    const many = Array.from({ length: 50 }, (_, i) => `Version ${i}.`);
    const long = read(file(header, theirs("Version 4.", { swipes: many, swipe_id: 4 }), theirs("Version 49.", { swipes: many, swipe_id: 49 })));
    expect(long.lines[0]!.versions).toHaveLength(CHAT_LIMITS.versions);
    expect(long.lines[0]!.versions[long.lines[0]!.showing]).toBe("Version 4.");
    expect(long.lines[1]!.versions[long.lines[1]!.showing]).toBe("Version 49.");
    // A number that points nowhere is not followed.
    expect(read(file(header, theirs("B.", { swipes: ["A.", "B."], swipe_id: 7 }))).lines[0]).toMatchObject({ showing: 1 });
  });

  it("leaves out records with no words and lines that are no record, and still reads the rest", () => {
    const text = `${JSON.stringify(header)}\n${JSON.stringify(theirs("Hello."))}\n{"name":"Marit Vos","mes":\n${JSON.stringify(theirs("   "))}\n[1,2]\n${JSON.stringify(mine("Hello back."))}\n`;
    const chat = read(text);
    expect(chat.lines).toHaveLength(2);
    expect(chat.empty).toBe(1);
    expect(chat.broken).toBe(2);
  });

  it("finds the player's name on their own lines when the first record does not give it", () => {
    const chat = read(file({ user_name: "unused", character_name: "unused", chat_metadata: {} }, theirs("Hello."), mine("Hello back.")));
    expect(chat.playerName).toBe("Wren Abbot");
    expect(chat.characterName).toBe("Marit Vos");
    // An old chat with no first record at all is still a chat.
    expect(read(file(theirs("Hello."), mine("Hello back."))).lines).toHaveLength(2);
  });

  it("says in plain words what a file is when it is no chat", () => {
    const why = (text: string): string => {
      const r = readChatFile(text);
      return r.ok ? "" : r.why;
    };
    expect(why("Just some words.")).toContain("not a SillyTavern chat");
    expect(why("")).toContain("not a SillyTavern chat");
    expect(why(JSON.stringify({ spec: "chara_card_v2", data: { name: "Marit Vos", first_mes: "Hello." } }))).toContain("character card");
    expect(why(JSON.stringify({ entries: { "0": { uid: 0, key: ["bell"], content: "The bell." } } }))).toContain("lorebook");
    expect(why(JSON.stringify({ spec: "x" }, null, 2))).toContain("not a SillyTavern chat");
    expect(why(file(header))).toContain("no lines in it yet");
    expect(why(Array.from({ length: CHAT_LIMITS.lines + 5 }, () => "{}").join("\n"))).toContain("more than");
  });

  it("makes a name one Cerberus can keep", () => {
    expect(plainName("  Marit\n[the keeper]  Vos ")).toBe("Marit the keeper Vos");
    expect(plainName("x".repeat(200))).toHaveLength(CHAT_LIMITS.name);
    expect(isTeller(" Narrator ")).toBe(true);
    expect(isTeller("Marit Vos")).toBe(false);
  });
});

describe("a line's words, as a story holds them", () => {
  const who = { name: "Marit Vos", playerName: "Wren Abbot", names: ["Marit Vos", "Tobias Crane", "Wren Abbot"], quotesAreTheirs: false };

  it("turns a mark that names who speaks into the narrator's own mark", () => {
    expect(replyText('The door opens.\n<say name="Tobias Crane" mood="tired">"Morning."</say>\nHe sits.', who)).toBe('The door opens.\n\n[Tobias Crane] "Morning."\n\nHe sits.');
    expect(replyText('<font color=#aabbcc name="Marit Vos" mood="calm">"Sit."</font> She points at the bench.', who)).toBe('[Marit Vos] "Sit."\n\nShe points at the bench.');
    // A colour alone names nobody.
    expect(replyText('<font color="#ff0000">"Sit,"</font> she says.', who)).toBe('"Sit," she says.');
    expect(replyText("<span name='Tobias Crane'>Fine.</span>", who)).toBe("[Tobias Crane] Fine.");
  });

  it("takes out what a reader never saw, and keeps the words of every other mark", () => {
    const raw = [
      "<think>She should lie here.</think>The tide is out.",
      "<!-- a note to self -->",
      "<scene>\nplace: the quay\nMarit: mending nets\n</scene>",
      '<check who="Wren Abbot" stat="wis" difficulty="12"/>',
      "<div>She says <i>nothing</i> for a <b>long</b> time.<br>Then she laughs &amp; turns away.</div>",
      "2 < 3, and a <b>bold</b> claim.",
    ].join("\n");
    expect(replyText(raw, who)).toBe("The tide is out.\n\nShe says *nothing* for a **long** time.\nThen she laughs & turns away.\n\n2 < 3, and a **bold** claim.");
    // A block that is never closed loses only its mark.
    expect(replyText("<think>The tide is out.", who)).toBe("The tide is out.");
  });

  it("reads a name and a colon as that person speaking, for names the chat knows and no others", () => {
    expect(replyText('Tobias Crane: "You came."\n\nNote: the lamp is out.\n\n**marit vos:** "Late."', who)).toBe('[Tobias Crane] "You came."\n\nNote: the lamp is out.\n\n[Marit Vos] "Late."');
  });

  it("gives lines in quotation marks to the reply's own writer only when asked to, and never to a teller", () => {
    const raw = '"You came."\n\nShe does not look up. "Sit."\n\n“Or stand.”';
    expect(replyText(raw, who)).toBe(raw);
    expect(replyText(raw, { ...who, quotesAreTheirs: true })).toBe('[Marit Vos] "You came."\n\nShe does not look up. "Sit."\n\n[Marit Vos] “Or stand.”');
    expect(replyText(raw, { ...who, name: "Narrator", quotesAreTheirs: true })).toBe(raw);
  });

  it("keeps the chat's own square brackets from being read as someone speaking", () => {
    expect(replyText("[Location: the quay] The tide is out.\n\nShe waits [as always].", who)).toBe("(Location: the quay) The tide is out.\n\nShe waits [as always].");
  });

  it("puts names in for the marks that stand for them", () => {
    expect(replyText("{{char}} looks at {{user}}. <BOT> nods to <USER>.", who)).toBe("Marit Vos looks at Wren Abbot. Marit Vos nods to Wren Abbot.");
    expect(playerText("I tell {{char}} that <i>I</i> am {{user}}.<br>Then I go.", who)).toBe("I tell Marit Vos that *I* am Wren Abbot.\nThen I go.");
    // A name is put in as it is written, whatever it holds.
    expect(replyText("{{user}} waits.", { ...who, playerName: "$' and $&" })).toBe("$' and $& waits.");
  });

  it("is quick with a line built to be slow", () => {
    const hard = ["<".repeat(60_000), "<think>".repeat(8_000), "<font>".repeat(5_000) + "</span>".repeat(4_000), "<!--".repeat(15_000), `<say name="${"x".repeat(50_000)}`, "[".repeat(60_000), `${"a:".repeat(30_000)}`];
    for (const text of hard) {
      const began = performance.now();
      replyText(text, { ...who, quotesAreTheirs: true });
      playerText(text, who);
      expect(performance.now() - began).toBeLessThan(700);
    }
  });
});

// ---- bringing it in ------------------------------------------------------------------------

let t: TestApp;
let api: Hono;

function begin(): void {
  t = makeTestApp();
  t.connect({});
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
}

afterEach(() => t?.cleanup());

const choices = (more: Partial<ChatChoices> = {}): ChatChoices => ({
  title: "The keeper's lamp",
  playerId: null,
  playerName: "Wren Abbot",
  place: "The lamp room",
  storyTime: "1811-05-14T08:20",
  weather: "Rain",
  quotesAreTheirs: true,
  perScene: CHAT_LIMITS.perScene.usual,
  ...more,
});

/** A chat of so many exchanges, each a line of the player's and a reply. */
const longChat = (exchanges: number): string =>
  file(header, theirs("Greeting."), ...Array.from({ length: exchanges }, (_, i) => [mine(`I do thing ${i + 1}.`), theirs(`Reply ${i + 1} is given.`)]).flat());

const person = (name: string) => t.world.listPeople().find((p) => p.name === name);
const spoken = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.role !== "event");

describe("a chat becomes a story", () => {
  it("shows what the chat holds before anything is brought in, set against the people of the world", () => {
    begin();
    t.world.createPerson({ name: "marit vos", role: "cast", summary: "", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" });
    const look = lookAtChat(t.world, read(SHORT), "Marit_Vos - 2026-11-02@19h40m12s.jsonl");
    expect(look).toMatchObject({
      title: "Marit Vos - 2026-11-02@19h40m12s",
      playerName: "Wren Abbot",
      playerMatch: null,
      mine: 4,
      replies: 4,
      withVersions: 2,
      hidden: 1,
      endsOnPlayer: true,
      quotesAreTheirs: true,
    });
    expect(look.others).toEqual([{ name: "Marit Vos", lines: 4, personId: person("marit vos")!.id, teller: false }]);
    expect(t.world.listStories()).toHaveLength(0);
  });

  it("makes the people, an opening with its versions, and one turn for each exchange", () => {
    begin();
    const before = t.world.listPeople().length;
    const brought = bringChatIn(t.world, read(SHORT), choices());
    expect(brought).toMatchObject({ turns: 4, scenes: 1, newPeople: ["Wren Abbot", "Marit Vos"], withVersions: 2, hidden: 1, unanswered: "I wait." });
    expect(t.world.listPeople()).toHaveLength(before + 2);
    expect(person("Wren Abbot")!.role).toBe("player");

    const story = t.world.getStory(brought.storyId)!;
    expect(story).toMatchObject({ title: "The keeper's lamp", player_id: person("Wren Abbot")!.id });
    const state = t.play.getState(t.world, brought.storyId);
    expect(state.scene).toMatchObject({ place: "The lamp room", storyTime: "1811-05-14T08:20", weather: "Rain" });
    expect(state.cast.filter((c) => c.present).map((c) => c.personId).sort()).toEqual([person("Wren Abbot")!.id, person("Marit Vos")!.id].sort());

    const lines = spoken(brought.storyId);
    expect(lines.map((m) => [m.role, m.text])).toEqual([
      ["narrator", "The lamp is already lit when you come in."],
      // Two lines of the player's in a row are one thing said.
      ["player", "I shake the rain off my coat.\n\nThen I ask where the keeper is."],
      ["narrator", '[Marit Vos] "Gone since Tuesday," she says.'],
      ["player", "I look at the bell."],
      ["narrator", "The bell is green with age."],
      ["narrator", "A gull lands on the sill."],
    ]);
    // The turns: an opening, two exchanges, and a reply that followed a reply.
    const turns = t.world.listTurns(brought.storyId);
    expect(turns.map((x) => x.kind)).toEqual(["opening", "send", "send", "continue"]);
    const rows = t.world.listMessages(brought.storyId).filter((m) => m.role !== "event");
    expect(rows.map((m) => turns.findIndex((x) => x.id === m.turn_id))).toEqual([0, 1, 1, 2, 2, 3]);
    // Every version the chat kept is here, and the one that was showing still shows.
    expect(t.world.listVariants(rows[0]!.id).map((v) => [v.text, v.status])).toEqual([
      ["The door stands open.", "done"],
      ["The lamp is already lit when you come in.", "done"],
      ["Nobody answers your knock.", "done"],
    ]);
    expect(t.world.listVariants(rows[4]!.id).map((v) => v.text)).toEqual(["The bell is green with age.", "The bell has no clapper."]);
  });

  it("can be played on from where it stopped, and Undo takes back one exchange at a time down to the opening", async () => {
    begin();
    const { storyId } = bringChatIn(t.world, read(SHORT), choices());
    expect(t.play.getState(t.world, storyId).canUndo).toBe(true);

    await t.play.prepare(t.world, storyId, { action: "send", text: "I wait.", note: "" });
    t.play.send(t.world, storyId, { text: "I wait.", note: "" });
    await t.play.settled(t.world, storyId);
    expect(spoken(storyId)).toHaveLength(8);
    // The narrator was sent the lines that were brought in, as the story so far.
    const last = spoken(storyId).at(-1)!;
    const sent = JSON.stringify(t.play.promptView(t.world, storyId, last.id, last.variant!.id));
    expect(sent).toContain("The bell is green with age.");
    expect(sent).toContain("Gone since Tuesday");

    expect(t.play.undo(t.world, storyId).text).toBe("I wait.");
    expect(spoken(storyId)).toHaveLength(6);
    t.play.undo(t.world, storyId);
    expect(spoken(storyId).at(-1)!.text).toBe("The bell is green with age.");
    expect(t.play.undo(t.world, storyId).text).toBe("I look at the bell.");
    expect(t.play.undo(t.world, storyId).text).toBe("I shake the rain off my coat.\n\nThen I ask where the keeper is.");
    expect(spoken(storyId).map((m) => m.text)).toEqual(["The lamp is already lit when you come in."]);
    expect(() => t.play.undo(t.world, storyId)).toThrow("The opening of a story stays.");
  });

  it("plays someone the world already has, tells a teller from a person, and names nobody twice", () => {
    begin();
    const sam = t.world.listPeople().find((p) => p.role === "player")!;
    const before = t.world.listPeople().length;
    const group = file(
      { user_name: "Wren Abbot", character_name: "unused", chat_metadata: {} },
      by("Narrator", false, "The ferry is late."),
      mine("I ask Tobias why."),
      by("Tobias Crane", false, '"Fog," he says.'),
      by("MARIT VOS", false, '"It is always fog."'),
      mine("I wait with them."),
      by("Narrator", false, 'The bell rings.\n\nTobias Crane: "There."'),
    );
    const brought = bringChatIn(t.world, read(group), choices({ playerId: sam.id, quotesAreTheirs: true }));
    expect(brought.newPeople).toEqual(["Tobias Crane", "MARIT VOS"]);
    expect(t.world.listPeople()).toHaveLength(before + 2);
    expect(t.world.getStory(brought.storyId)!.player_id).toBe(sam.id);
    expect(spoken(brought.storyId).map((m) => m.text)).toEqual([
      "The ferry is late.",
      "I ask Tobias why.",
      '[Tobias Crane] "Fog," he says.',
      '[MARIT VOS] "It is always fog."',
      "I wait with them.",
      'The bell rings.\n\n[Tobias Crane] "There."',
    ]);
    // A second chat with the same people adds nobody.
    const again = bringChatIn(t.world, read(group), choices({ playerId: sam.id, title: "Again" }));
    expect(again.newPeople).toEqual([]);
    expect(t.world.listPeople()).toHaveLength(before + 2);
  });

  it("begins with the player's line when the chat does, and refuses a chat with nothing to bring", () => {
    begin();
    const { storyId } = bringChatIn(t.world, read(file(header, mine("I knock."), theirs("Nobody answers."))), choices());
    expect(spoken(storyId).map((m) => [m.role, m.text])).toEqual([
      ["player", "I knock."],
      ["narrator", "Nobody answers."],
    ]);
    expect(t.world.listTurns(storyId).map((x) => x.kind)).toEqual(["opening"]);
    expect(() => bringChatIn(t.world, read(file(header, mine("Only me."))), choices())).toThrow("no reply in it yet");
    expect(() => bringChatIn(t.world, read(SHORT), choices({ title: "  " }))).toThrow("Give the story a title.");
    expect(() => bringChatIn(t.world, read(SHORT), choices({ playerId: 98_765 }))).toThrow("Choose who you play.");
    // Nothing of a refused chat is left behind.
    expect(t.world.listStories()).toHaveLength(1);
    expect(person("Wren Abbot")).toBeDefined();
  });

  it("cuts a long chat into scenes, and tells the narrator the old ones in short, never whole", async () => {
    begin();
    const brought = bringChatIn(t.world, read(longChat(64)), choices({ perScene: 30 }));
    // 65 turns with the greeting: 30, and 35 for the last, since five alone would be no scene.
    expect(brought).toMatchObject({ turns: 65, scenes: 2 });
    const scenes = t.world.listScenes(brought.storyId);
    expect(scenes.map((s) => s.status)).toEqual(["ended", "open"]);
    const account = t.world.memory.sceneNoteText(scenes[0]!.id)!.text;
    expect(account.startsWith(UNREAD_MARK)).toBe(true);
    expect(account).toContain("It began: Greeting.");
    expect(account).toContain("It ended: Reply 29 is given.");

    const three = bringChatIn(t.world, read(longChat(74)), choices({ perScene: 30, title: "Three scenes" }));
    expect(three.scenes).toBe(3);
    expect(t.world.listScenes(three.storyId).map((s) => s.status)).toEqual(["ended", "ended", "open"]);

    // With three scenes, the first is told by its stand-in and the last two in full.
    await t.play.prepare(t.world, three.storyId, { action: "send", text: "I go on.", note: "" });
    t.play.send(t.world, three.storyId, { text: "I go on.", note: "" });
    await t.play.settled(t.world, three.storyId);
    const last = spoken(three.storyId).at(-1)!;
    const sent = JSON.stringify(t.play.promptView(t.world, three.storyId, last.id, last.variant!.id));
    expect(sent).toContain(UNREAD_MARK);
    expect(sent).not.toContain("Reply 12 is given.");
    expect(sent).toContain("Reply 40 is given.");
    expect(sent).toContain("Reply 74 is given.");
  });

  it("gives only the newest finished scenes their first and last lines, so a very long chat stays small in the prompt", () => {
    begin();
    const { storyId, scenes } = bringChatIn(t.world, read(longChat(149)), choices({ perScene: 10 }));
    expect(scenes).toBe(15);
    const accounts = t.world.listScenes(storyId).filter((s) => s.status === "ended").map((s) => t.world.memory.sceneNoteText(s.id)!.text);
    expect(accounts).toHaveLength(14);
    expect(accounts.slice(0, 14 - STAND_INS_WITH_LINES).every((a) => a === UNREAD_MARK)).toBe(true);
    expect(accounts.slice(14 - STAND_INS_WITH_LINES).every((a) => a.includes("It began:") && a.includes("It ended:"))).toBe(true);
    // Under the mark alone, a scene still counts as not read.
    expect(unreadSteps(t.world, storyId).filter((s) => "sceneId" in s)).toHaveLength(14);
  });

  it("words a stand-in from where a scene began and ended, cut to a few lines", () => {
    begin();
    expect(standInAccount("", "")).toBe(UNREAD_MARK);
    expect(standInAccount("Only this.", "Only this.")).toBe(`${UNREAD_MARK}\nIt began: Only this.`);
    const long = standInAccount("a ".repeat(400), "b ".repeat(400));
    expect(long.length).toBeLessThan(700);
    expect(long).toContain("…");
  });
});

describe("old lines are read into memory only when asked", () => {
  const runs = (storyId: number): { kind: string; status: string }[] => t.world.db.all<{ kind: string; status: string }>("SELECT kind, status FROM note_runs WHERE story_id = ? ORDER BY id", storyId);

  it("asks no AI anything on the way in, and says how much there is to read", () => {
    begin();
    const { storyId } = bringChatIn(t.world, read(longChat(64)), choices({ perScene: 30 }));
    expect(runs(storyId)).toEqual([]);
    expect(t.world.memory.listFacts().filter((f) => f.source?.storyId === storyId)).toEqual([]);
    const steps = unreadSteps(t.world, storyId);
    // 65 replies, and the account of the one scene that is over.
    expect(steps.filter((s) => "turnId" in s)).toHaveLength(65);
    expect(steps.filter((s) => "sceneId" in s)).toHaveLength(1);
    // In the story's own order: the first scene's replies, its account, then the rest.
    expect("sceneId" in steps[30]!).toBe(true);
    expect(oldLines(t.world, t.play.notes)).toEqual({ canTake: true, stories: [{ storyId, replies: 65, scenes: 1, reading: null }] });
  });

  it("reads them one request at a time when asked, the scenes' accounts with them, and then has nothing left", async () => {
    begin();
    const { storyId } = bringChatIn(t.world, read(longChat(34)), choices({ perScene: 12 }));
    const todo = unreadSteps(t.world, storyId);
    expect(todo).toHaveLength(35 + 2);
    t.play.notes.catchUp(t.world, storyId);
    expect(t.play.notes.catchingUp(t.world, storyId)).toEqual({ done: 0, of: 37 });
    await t.play.notes.settled(t.world, storyId);
    expect(t.play.notes.catchingUp(t.world, storyId)).toBeNull();
    // One run for each reply and one for each finished scene: nothing else was asked.
    const all = runs(storyId);
    expect(all.filter((r) => r.kind === "reply")).toHaveLength(35);
    expect(all.filter((r) => r.kind === "scene")).toHaveLength(2);
    expect(all.every((r) => r.status === "done")).toBe(true);
    expect(unreadSteps(t.world, storyId)).toEqual([]);
    for (const s of t.world.listScenes(storyId).filter((x) => x.status === "ended")) {
      expect(t.world.memory.sceneNoteText(s.id)!.text.startsWith(UNREAD_MARK)).toBe(false);
    }
    expect(oldLines(t.world, t.play.notes).stories).toEqual([]);
    // Asked again, there is nothing to do.
    t.play.notes.catchUp(t.world, storyId);
    expect(t.play.notes.catchingUp(t.world, storyId)).toBeNull();
  });

  it("can be stopped, keeps what was read, and carries on from there when asked again", async () => {
    begin();
    const { storyId } = bringChatIn(t.world, read(longChat(20)), choices());
    t.play.notes.catchUp(t.world, storyId);
    t.play.notes.stopCatchUp(t.world, storyId);
    await t.play.notes.settled(t.world, storyId);
    expect(t.play.notes.catchingUp(t.world, storyId)).toBeNull();
    const left = unreadSteps(t.world, storyId).length;
    expect(left).toBeGreaterThan(0);
    t.play.notes.catchUp(t.world, storyId);
    expect(t.play.notes.catchingUp(t.world, storyId)).toEqual({ done: 0, of: left });
    await t.play.notes.settled(t.world, storyId);
    expect(unreadSteps(t.world, storyId)).toEqual([]);
  });

  it("refuses in plain words while notes are switched off, and a story that is played is never listed", async () => {
    begin();
    const { storyId } = bringChatIn(t.world, read(SHORT), choices());
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), enabled: false });
    expect(() => t.play.notes.catchUp(t.world, storyId)).toThrow("Notes are switched off");
    expect(oldLines(t.world, t.play.notes).canTake).toBe(false);
    expect(oldLines(t.world, t.play.notes).stories.map((s) => s.storyId)).toEqual([storyId]);
  });
});

describe("the addresses the page talks to", () => {
  const post = async <T>(path: string, body?: string): Promise<{ status: number; json: T }> => {
    const res = await api.request(`http://localhost/api/worlds/${t.world.id}/chats${path}`, {
      method: "POST",
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/octet-stream" }) },
      body,
    });
    return { status: res.status, json: (await res.json()) as T };
  };

  it("looks at a file, brings it in with what was chosen, and reads its old lines on request", async () => {
    begin();
    const look = await post<ChatLook>(`/look?name=${encodeURIComponent("Marit Vos - evening.jsonl")}`, SHORT);
    expect(look.status).toBe(200);
    expect(look.json).toMatchObject({ title: "Marit Vos - evening", playerName: "Wren Abbot", replies: 4 });

    const made = await post<{ brought: ChatBrought; world: { stories: { id: number; title: string }[]; people: { name: string }[] } }>(`?choices=${encodeURIComponent(JSON.stringify(choices()))}`, SHORT);
    expect(made.status).toBe(200);
    const storyId = made.json.brought.storyId;
    expect(made.json.world.stories.map((s) => s.title)).toContain("The keeper's lamp");
    expect(made.json.world.people.map((p) => p.name)).toContain("Marit Vos");

    const res = await api.request(`http://localhost/api/worlds/${t.world.id}/chats/old-lines`, { headers: { host: "localhost:42070" } });
    expect(((await res.json()) as OldLinesView).stories).toEqual([{ storyId, replies: 4, scenes: 0, reading: null }]);

    const started = await post<OldLinesView>(`/old-lines/${storyId}/read`);
    expect(started.json.stories[0]!.reading).toEqual({ done: 0, of: 4 });
    const stopped = await post<OldLinesView>(`/old-lines/${storyId}/stop`);
    expect(stopped.status).toBe(200);
    await t.play.notes.settled(t.world, storyId);
  });

  it("refuses what is no chat, a request it cannot read, and a story that was not brought in", async () => {
    begin();
    const no = await post<{ error: string }>("/look?name=x.jsonl", "Just some words.");
    expect(no.status).toBe(400);
    expect(no.json.error).toContain("not a SillyTavern chat");
    expect((await post<{ error: string }>("?choices=nonsense", SHORT)).status).toBe(400);
    expect((await post<{ error: string }>("/old-lines/999/read")).status).toBe(404);
    expect(t.world.listStories()).toHaveLength(0);
  });
});
