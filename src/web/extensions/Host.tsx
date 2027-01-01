// The frames that extensions run in, for as long as a story is open.
//
// A frame that is moved in the page starts over, so all of them stay in one
// place beside the story and are never moved. On the page "Extensions" the
// one that is picked is laid over the room left for it there; the rest of the
// time they can't be seen and go on hearing what happens.
//
// What a frame says is taken as a question from a stranger: it is known by
// which frame it came from, and answered only with what that extension asked
// to use before the player put it in.

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { CALL_NEEDS, EXTENSION_LIMITS, HOOK_NEEDS, type Call, type Extension, type Hook, type SeenPerson, type SeenStory } from "../../shared/extensions.ts";
import type { Person, PlayState } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";

/** How long a message waits for each extension before it goes as it stands. */
const SEND_WAIT_MS = 5_000;
/** How long a message waits for one that has not opened yet. */
const OPEN_WAIT_MS = 2_000;

interface Writing {
  text: string;
  note: string;
}
interface Host {
  /** The ones that are switched on. */
  list: Extension[];
  /** What the story looks like now, and whether a reply is being written. */
  story: (state: PlayState | null, busy: boolean) => void;
  /** A message on its way: each extension that may has a moment to change it. */
  beforeSend: (writing: Writing) => Promise<Writing>;
  slot: RefObject<HTMLDivElement | null>;
  shown: string | null;
  show: (id: string | null) => void;
}

const HostContext = createContext<Host | null>(null);
export const useExtensions = (): Host => useContext(HostContext)!;

const seenPerson = (p: Person): SeenPerson => ({ name: p.name, summary: p.summary, look: p.look, voice: p.voice, want: p.want, refuses: p.refuses, notes: p.notes });

/** The story as an extension may see it: what stands on the player's own screen, without their private notes. */
export function seenStory(s: PlayState): SeenStory {
  const here = new Set(s.cast.filter((c) => c.present).map((c) => c.personId));
  return {
    title: s.story.title,
    world: s.world.name,
    you: s.people.find((p) => p.id === s.story.playerId)?.name ?? "",
    scene: { place: s.scene.place, time: s.scene.storyTime, weather: s.scene.weather },
    people: s.people.filter((p) => here.has(p.id) && p.id !== s.story.playerId).map(seenPerson),
    lines: s.messages.flatMap((m) => (m.role === "player" || m.role === "narrator" ? [{ id: m.id, by: m.role === "player" ? ("you" as const) : ("narrator" as const), text: m.text }] : [])).slice(-100),
  };
}

const may = (ext: Extension, need: Extension["uses"][number] | null): boolean => need === null || ext.uses.includes(need);

export function ExtensionHost({ section, children }: { section: string | null; children: ReactNode }) {
  const [list, setList] = useState<Extension[]>([]);
  const [shown, show] = useState<string | null>(null);
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  /** The frames that have said they are ready, and were told the story. */
  const ready = useRef(new Set<string>());
  /** The ones that did not open in time for a message. */
  const late = useRef(new Set<string>());
  const waiting = useRef(new Map<string, (data: unknown) => void>());
  const now = useRef<PlayState | null>(null);
  const told = useRef<{ reply: string | null; here: Set<number> } | null>(null);
  const slot = useRef<HTMLDivElement>(null);
  const listRef = useRef(list);
  listRef.current = list;

  // Settings can be opened from inside the story, and that is where they are put in, switched and removed.
  useEffect(() => {
    if (section === "settings") return;
    void api.extensions().then(
      (all) => setList(all.filter((x) => x.on)),
      () => undefined,
    );
  }, [section]);

  const say = useCallback((id: string, message: Record<string, unknown>): void => {
    // A frame closed off like this has no address of its own to name. What it is sent is meant for it alone: the window is its.
    frames.current.get(id)?.contentWindow?.postMessage({ cerberus: 1, ...message }, "*");
  }, []);

  /** The theme's own five colours, so that a page of theirs can look as if it belongs here. */
  const dress = useCallback(
    (id: string): void => {
      const now = getComputedStyle(document.documentElement);
      const of = (name: string): string => now.getPropertyValue(name).trim();
      say(id, { look: { ground: of("--ground"), ink: of("--now"), quiet: of("--k3"), edge: of("--edge"), accent: of("--evil") } });
    },
    [say],
  );

  const announce = useCallback(
    (hook: Hook, data: unknown, only?: string): void => {
      for (const ext of listRef.current) if ((!only || ext.id === only) && ready.current.has(ext.id) && may(ext, HOOK_NEEDS[hook])) say(ext.id, { hook, data });
    },
    [say],
  );

  useEffect(() => {
    const answers: Record<Call, (ext: Extension, data: unknown) => unknown> = {
      story: () => (now.current ? seenStory(now.current) : null),
      ask: (ext, data) => {
        const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
        return api.extensionAsk(ext.id, typeof d.text === "string" ? d.text : "", typeof d.system === "string" ? d.system : "");
      },
      save: async (ext, data) => void (await api.extensionSave(ext.id, data)),
      load: (ext) => api.extensionSaved(ext.id),
    };
    const hear = (e: MessageEvent): void => {
      const ext = listRef.current.find((x) => frames.current.get(x.id)?.contentWindow === e.source && e.source !== null);
      const m = e.data as Record<string, unknown> | null;
      if (!ext || typeof m !== "object" || m === null || m.cerberus !== 1) return;
      if (m.ready === true) {
        ready.current.add(ext.id);
        dress(ext.id);
        if (now.current) announce("open", seenStory(now.current), ext.id);
      } else if (typeof m.heard === "string") {
        waiting.current.get(`${ext.id} ${m.heard}`)?.(m.data);
      } else if (typeof m.call === "string" && typeof m.id === "number") {
        const { call, id } = m;
        const answer = async (): Promise<unknown> => {
          if (!Object.hasOwn(CALL_NEEDS, call)) throw new Error(`Cerberus has no "${call.slice(0, 40)}".`);
          const need = CALL_NEEDS[call as Call];
          if (!may(ext, need)) throw new Error(`cerberus.json has to ask for "${need}" under "uses" first.`);
          return answers[call as Call](ext, m.data);
        };
        answer().then(
          (data) => say(ext.id, { answer: id, data }),
          (err: unknown) => say(ext.id, { answer: id, problem: messageOf(err) }),
        );
      }
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, [announce, dress, say]);

  const story = useCallback(
    (state: PlayState | null, busy: boolean): void => {
      const first = now.current === null && state !== null;
      now.current = state;
      if (!state || busy) return;
      const reply = state.messages.findLast((m) => m.id === state.lastNarratorId);
      const key = reply ? `${reply.id} ${reply.variantIndex} ${reply.variantCount}` : null;
      const here = new Set(state.cast.filter((c) => c.present && c.personId !== state.story.playerId).map((c) => c.personId));
      const was = told.current;
      told.current = { reply: key, here };
      if (first) announce("open", seenStory(state));
      if (!was) return;
      if (reply && key !== was.reply) announce("reply", { id: reply.id, text: reply.text });
      for (const id of here) {
        const person = was.here.has(id) ? undefined : state.people.find((p) => p.id === id);
        if (person) announce("person", seenPerson(person));
      }
    },
    [announce],
  );

  const beforeSend = useCallback(
    async (writing: Writing): Promise<Writing> => {
      let out = writing;
      // One after another, so that each works on what the last one left.
      for (const ext of listRef.current) {
        if (!may(ext, "send")) continue;
        // One that is still opening is waited for, once. One that never opens holds nothing up again.
        for (const end = Date.now() + OPEN_WAIT_MS; !ready.current.has(ext.id) && !late.current.has(ext.id) && Date.now() < end; ) await new Promise((r) => setTimeout(r, 50));
        if (!ready.current.has(ext.id)) {
          late.current.add(ext.id);
          continue;
        }
        const id = crypto.randomUUID?.() ?? String(Math.random());
        const key = `${ext.id} ${id}`;
        const back = await new Promise<unknown>((done) => {
          waiting.current.set(key, done);
          setTimeout(() => done(null), SEND_WAIT_MS);
          say(ext.id, { hook: "send", id, data: out });
        });
        waiting.current.delete(key);
        const b = (typeof back === "object" && back !== null ? back : {}) as Record<string, unknown>;
        // A message is never lost to one: what it would leave empty stays as it was.
        const text = typeof b.text === "string" && b.text.trim() && b.text.length <= EXTENSION_LIMITS.message ? b.text : out.text;
        const note = typeof b.note === "string" && b.note.length <= EXTENSION_LIMITS.message ? b.note : out.note;
        out = { text, note };
      }
      return out;
    },
    [say],
  );

  const open = section === "extensions" ? (list.find((x) => x.id === shown) ?? list[0])?.id : undefined;
  useEffect(() => void (open && dress(open)), [open, dress]);
  const room = useRoom(slot, open !== undefined);
  const host = useMemo<Host>(() => ({ list, story, beforeSend, slot, shown: open ?? null, show }), [list, story, beforeSend, open]);
  return (
    <HostContext.Provider value={host}>
      {children}
      {list.map((ext) => (
        <iframe
          key={`${ext.id} ${ext.stamp}`}
          className="ext-frame"
          title={ext.name}
          ref={(el) => {
            // This runs again at every drawing of the page. Only a frame that is another one has still to say it is ready.
            if (el && frames.current.get(ext.id) !== el) {
              frames.current.set(ext.id, el);
              ready.current.delete(ext.id);
              late.current.delete(ext.id);
            }
          }}
          // Nothing but scripts: no address of its own, no storage, no windows, no forms, no way to the page round it.
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          allow=""
          src={api.extensionFrame(ext.id, ext.stamp)}
          data-open={ext.id === open && room ? "" : undefined}
          tabIndex={ext.id === open ? undefined : -1}
          aria-hidden={ext.id === open ? undefined : true}
          style={ext.id === open && room ? room : undefined}
        />
      ))}
    </HostContext.Provider>
  );
}

/** Where on the screen the room for a frame is, kept up as the page moves under it. */
function useRoom(slot: RefObject<HTMLDivElement | null>, on: boolean): { left: number; top: number; width: number; height: number } | null {
  const [room, setRoom] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    if (!on) return setRoom(null);
    const look = (): void => {
      const r = slot.current?.getBoundingClientRect();
      setRoom((was) => (!r ? null : was && was.left === r.left && was.top === r.top && was.width === r.width && was.height === r.height ? was : { left: r.left, top: r.top, width: r.width, height: r.height }));
    };
    look();
    const size = new ResizeObserver(look);
    if (slot.current) size.observe(slot.current);
    size.observe(document.documentElement);
    window.addEventListener("scroll", look, { capture: true, passive: true });
    window.addEventListener("resize", look);
    return () => {
      size.disconnect();
      window.removeEventListener("scroll", look, { capture: true });
      window.removeEventListener("resize", look);
    };
  }, [slot, on]);
  return room;
}

/** The story's page "Extensions": one of them at a time, in the room left for it. */
export function ExtensionsPage() {
  const { list, slot, shown, show } = useExtensions();
  return (
    <main className="page" aria-labelledby="page-title">
      <div className="page-head">
        <div>
          <h1 id="page-title">Extensions</h1>
          <p>Made by other people, and closed off from the rest of Cerberus. Add, switch off or remove them in Settings.</p>
        </div>
      </div>
      {list.length > 1 && (
        <div className="btn-row" role="group" aria-label="Which extension">
          {list.map((x) => (
            <button key={x.id} type="button" className="btn" aria-pressed={x.id === shown} onClick={() => show(x.id)}>
              {x.name}
            </button>
          ))}
        </div>
      )}
      <div className="ext-room" ref={slot} />
    </main>
  );
}
