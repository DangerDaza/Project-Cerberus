// What a file is, when it was chosen in the wrong place or cannot be used.
//
// Cerberus reads four kinds of SillyTavern file, each on a page of its own:
// character cards, lorebooks, chats and presets. SillyTavern writes a good
// many more that end in the same three letters, and takes in files of other
// apps besides. "That file could not be read" is no help to someone holding
// one of those, so a reader that has given up on a file asks here what it is,
// and says that, with where it goes or what to do with it.
//
// The kinds are told apart by the names of a file's own fields. Pure, runs in
// a browser as well as on the server, and never throws.

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/** The four kinds that are read here. */
export type StKind = "card" | "lorebook" | "chat" | "preset";

const has = (r: Rec, ...keys: string[]): boolean => keys.every((k) => k in r);
const inner = (r: Rec): Rec => (isRec(r.data) ? r.data : {});

const VIA = (what: string): string => `${what} Cerberus reads only SillyTavern's own files: bring it into SillyTavern, export it from there, and bring that file in here.`;

const KINDS: { kind: StKind | null; is: (r: Rec) => boolean; say: string }[] = [
  // Files of other apps that SillyTavern turns into its own when they are brought in there.
  { kind: null, is: (r) => "lorebookVersion" in r, say: VIA("That file is a lorebook from NovelAI.") },
  { kind: null, is: (r) => r.kind === "memory" && Array.isArray(r.entries), say: VIA("That file is a memory book from Agnai.") },
  { kind: null, is: (r) => r.type === "risu" && Array.isArray(r.data), say: VIA("That file is a lorebook from RisuAI.") },
  { kind: null, is: (r) => r.type === "risuChat", say: VIA("That file is a chat from RisuAI.") },
  { kind: null, is: (r) => has(r, "savedsettings", "actions"), say: VIA("That file is a story saved from KoboldAI Lite.") },
  { kind: null, is: (r) => "histories" in r, say: VIA("That file is a set of chats from Character.AI.") },
  { kind: null, is: (r) => Array.isArray(r.data_visible), say: VIA("That file is a chat from text-generation-webui (oobabooga).") },

  // The four that are read here.
  {
    kind: "card",
    is: (r) => (typeof r.spec === "string" && r.spec.startsWith("chara_card")) || [r, inner(r)].some((d) => ["first_mes", "char_greeting", "char_persona"].some((k) => k in d)),
    say: "That file is a character card. A card is brought in on a world's Characters page, and its lorebook on the Lorebooks page.",
  },
  { kind: "chat", is: (r) => "chat_metadata" in r || ("mes" in r && "is_user" in r), say: "That file is a chat. A chat is brought in on a world's Stories page." },
  { kind: "lorebook", is: (r) => "entries" in r || r.spec === "lorebook_v3", say: "That file is a lorebook. A lorebook is brought in on a world's Lorebooks page." },
  {
    kind: "preset",
    is: (r) => Array.isArray(r.prompts) || Array.isArray(inner(r).prompts) || "chat_completion_source" in r || "main_prompt" in r,
    say: "That file is a preset. A preset is brought in under Presets, in Settings.",
  },

  // SillyTavern's own, with nothing in them that Cerberus takes.
  { kind: null, is: (r) => Array.isArray(r.members) && "chat_id" in r, say: "That file is a SillyTavern group: it lists who is in the group and holds none of what was said. The group's chats are the .jsonl files in SillyTavern's \"group chats\" folder." },
  {
    kind: null,
    is: (r) => ["instruct", "context", "sysprompt", "reasoning"].filter((k) => isRec(r[k])).length > 0,
    say: "That file is an export of SillyTavern's Advanced Formatting page: how a prompt is marked up for a local model. Cerberus marks its prompts up itself and has no use for it. The presets it reads are the Chat Completion ones.",
  },
  { kind: null, is: (r) => has(r, "input_sequence", "output_sequence"), say: "That file is an instruct template: the marks SillyTavern puts round each message for a local model. Cerberus has no use for it. The presets it reads are SillyTavern's Chat Completion ones." },
  { kind: null, is: (r) => "story_string" in r, say: "That file is a context template: how SillyTavern lays out a prompt for a local model. Cerberus lays its prompts out itself. The presets it reads are SillyTavern's Chat Completion ones." },
  { kind: null, is: (r) => has(r, "prefix", "suffix", "separator"), say: "That file is a reasoning template: how SillyTavern finds a local model's thinking in its reply. Cerberus has no use for it. The presets it reads are SillyTavern's Chat Completion ones." },
  {
    kind: null,
    is: (r) => has(r, "temp", "rep_pen") || "tail_free_sampling" in r || "phrase_rep_pen" in r,
    say: "That file is a preset for a Text Completion, KoboldAI or NovelAI connection: numbers for how a model picks its words, and no writing. Cerberus reads SillyTavern's Chat Completion presets. The numbers can be typed into a new preset by hand.",
  },
  { kind: null, is: (r) => has(r, "personas", "persona_descriptions"), say: "That file is a backup of SillyTavern's personas. Cerberus doesn't read it. Add yourself on a world's Characters page, and paste your persona's description in there." },
  { kind: null, is: (r) => has(r, "power_user") || has(r, "oai_settings"), say: "That file is SillyTavern's own settings file. Cerberus doesn't read it, and it can hold passwords, so take care who sees it. A preset is saved to a file of its own with the Export button above SillyTavern's list of presets." },
  { kind: null, is: (r) => Array.isArray(r.qrList), say: "That file is a set of SillyTavern's Quick Replies. Cerberus runs no scripts and doesn't read it." },
  { kind: null, is: (r) => "findRegex" in r, say: "That file is a SillyTavern regex script. Cerberus runs no scripts and doesn't read it." },
  { kind: null, is: (r) => has(r, "main_text_color", "blur_tint_color"), say: "That file is a SillyTavern theme. Cerberus has themes of its own, under Settings." },
  // Last, because these two names are common.
  { kind: null, is: (r) => Array.isArray(r.messages), say: VIA("That file is a chat from another app, such as Agnai.") },
  {
    kind: null,
    is: (r) => typeof r.name === "string" && typeof r.content === "string",
    say: "That file is a SillyTavern system prompt: one text that tells a local model its job. Cerberus reads SillyTavern's Chat Completion presets. If the text is about how to write, it can be pasted into a new preset as a patch of its own.",
  },
];

/** What a file's JSON is, in a sentence or two. Null when it is one of `own`, the kinds that were asked for, or nothing that is known. */
export function whatItIs(parsed: unknown, ...own: StKind[]): string | null {
  if (!isRec(parsed)) return null;
  const found = KINDS.find((k) => k.is(parsed));
  return found && !(found.kind && own.includes(found.kind)) ? found.say : null;
}

/** How much of a text is looked at to tell what it is. */
const LOOK = 4000;

/** What a text that is not one JSON document is, or null when it is `own` or nothing that is known. */
export function whatTextIs(text: string, ...own: StKind[]): string | null {
  const head = text.slice(0, LOOK).replace(/^\uFEFF/, "").trimStart();
  if (!head) return text.trim() ? null : "That file is empty.";
  if (head.startsWith("<")) {
    return /^<(!doctype|html|head|body|\?xml)/i.test(head) ? "That file is a web page, not the file itself. That happens when a site asks for a sign-in instead of sending the file: open its page, and use its own download button." : null;
  }
  if (/^(\{\s*("|\}|$)|\[\s*([{["\]]|$))/.test(head)) {
    // One record to a line is a chat. Anything else that opens like this is JSON that breaks off or was damaged.
    const newline = text.indexOf("\n");
    const first = newline < 0 ? "" : text.slice(0, newline).replace(/^\uFEFF/, "").trim();
    try {
      return whatItIs(JSON.parse(first), ...own);
    } catch {
      return "That file is damaged: it opens as it should and then breaks off or stops making sense, so none of it can be trusted. Export it again.";
    }
  }
  if (/^name:/m.test(head) && /^(context|greeting):/m.test(head)) {
    return "That file is a character written as YAML, an old way of keeping one. Bring it into SillyTavern, export the character from there as PNG or JSON, and bring that in here.";
  }
  if (own.includes("chat") && /^[^\n:]{1,80}: \S/.test(head)) {
    return "That file looks like a chat saved as plain text. Such a file doesn't say for certain who wrote what, where one message ends, or which versions a reply had. In SillyTavern, export the chat as JSONL instead, and bring that file in.";
  }
  return null;
}

const starts = (bytes: Uint8Array, at: number, sign: readonly number[]): boolean => bytes.length >= at + sign.length && sign.every((b, i) => bytes[at + i] === b);

/** What a file that is not text is, or null when it could be text or is nothing that is known. A PNG is left to whoever reads one. */
export function whatBytesAre(bytes: Uint8Array): string | null {
  if (bytes.length === 0) return "That file is empty.";
  if (starts(bytes, 0, [0x50, 0x4b, 0x03, 0x04])) {
    return "That file is a zipped one. If it is a character (.charx or .byaf), bring it into SillyTavern, export the character from there as PNG or JSON, and bring that in here. Any other zipped file has to be extracted first.";
  }
  const picture = starts(bytes, 0, [0xff, 0xd8, 0xff])
    ? "JPEG"
    : starts(bytes, 0, [0x52, 0x49, 0x46, 0x46]) && starts(bytes, 8, [0x57, 0x45, 0x42, 0x50])
      ? "WebP"
      : starts(bytes, 0, [0x47, 0x49, 0x46, 0x38])
        ? "GIF"
        : starts(bytes, 4, [0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69])
          ? "AVIF"
          : null;
  if (picture) {
    return `That picture is a ${picture}. SillyTavern keeps a character inside a PNG picture only, and turning one into a ${picture} loses the character. Export it from SillyTavern again, as PNG or JSON.`;
  }
  return null;
}
