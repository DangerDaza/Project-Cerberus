// The person's own versions of the prompts the app runs on.
//
// Every AI job here starts from a text written in the code: the narrator's
// rules, the note-taker's, and so on. Settings lets a person change any of
// them. This file is the one place that says which version is used: each
// job asks `edited(id, theDefault)` where it used to read the default.
//
// What is in force is held here in memory, and only the running app puts
// anything in (when it starts, and when Settings saves). A tool that plays a
// test story never does, so a test always measures the defaults, whatever
// the settings it borrowed its connections from hold.
//
// It brings in nothing, so any file can ask it without a circle.

/** The versions of the world something is being done for, or null when that is no world. Only the running app says which. */
let ofWorld: () => Record<string, string> | null = () => null;

export function usePromptEditsOfWorld(source: () => Record<string, string> | null): void {
  ofWorld = source;
}

let inForce: ReadonlyMap<string, string> = new Map();

/** Put the person's versions in force. An empty one is not a version. */
export function usePromptEdits(edits: Record<string, string>): void {
  inForce = new Map(
    Object.entries(edits).filter(
      ([, text]) => typeof text === "string" && text.trim().length > 0,
    ),
  );
}

/** The person's version of a prompt if they have one, otherwise the default. */
export function edited(id: string, theDefault: string): string {
  const own = ofWorld();
  if (own) return own[id]?.trim() ? own[id] : theDefault;
  return inForce.get(id) ?? theDefault;
}
