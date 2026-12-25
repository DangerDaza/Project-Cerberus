// Small pieces the three panels of the Lorebooks page share, and the words
// that say where a book is in use and why an entry was told.

import { useEffect, useState, type ReactNode } from "react";
import type { LoreBook, LoreHow, LoreLink, LoreView } from "../../shared/lore.ts";
import { sameLink } from "../../shared/lore.ts";
import { href } from "../App.tsx";

/** Why an entry was told, to finish the sentence "It was told because ...". */
export const HOW_WORDS: Record<LoreHow, string> = {
  always: "told with every reply",
  key: "a keyword came up",
  meaning: "what was said meant nearly the same",
  other: "another entry brought it in",
  sticky: "still being told",
  more: "found by looking further back",
};

function listed(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Where a book is in use, as names. Empty when it is on the shelf. */
export function usedNames(links: readonly LoreLink[], view: LoreView): string[] {
  const names: string[] = [];
  if (links.some((l) => l.kind === "world")) names.push("the whole world");
  for (const s of view.stories) if (links.some((l) => l.kind === "story" && l.id === s.id)) names.push(`the story “${s.title}”`);
  for (const p of view.people) if (links.some((l) => l.kind === "person" && l.id === p.id)) names.push(p.name);
  return names;
}

/** The deleted people and stories a book is still kept for, as names. */
export function goneNames(links: readonly LoreLink[], view: LoreView): string[] {
  const names: string[] = [];
  for (const s of view.gone.stories) if (links.some((l) => l.kind === "story" && l.id === s.id)) names.push(`the story “${s.title}”`);
  for (const p of view.gone.people) if (links.some((l) => l.kind === "person" && l.id === p.id)) names.push(p.name);
  return names;
}

/** Where a book is in use, as a sentence. */
export function usedWords(book: LoreBook, view: LoreView): string {
  const names = usedNames(book.links, view);
  const gone = goneNames(book.links, view);
  const kept = gone.length === 0 ? "" : ` Still kept for ${listed(gone)}, deleted for now: put back, and the book is in use there again.`;
  if (names.length === 0) return `On the shelf. Nothing in it is told until it is put to use.${kept}`;
  return `In use for ${listed(names)}.${book.enabled ? "" : " Switched off, so nothing in it is told."}${kept}`;
}

/** Whether anything in a book can be told at all. */
export function inUse(book: LoreBook, view: LoreView): boolean {
  return book.enabled && usedNames(book.links, view).length > 0;
}

export { href };

// ---- form pieces ---------------------------------------------------------------------

/**
 * A number you can type. What is typed is kept as typed while it is being
 * typed, so the box can be emptied on the way to another number; only a real
 * number is handed on, and leaving the box with nonsense in it puts the last
 * real one back.
 */
export function NumberBox({
  label,
  value,
  min,
  max,
  onChange,
  hint,
  blank,
}: {
  label: string;
  /** null only where `blank` is given. */
  value: number | null;
  min: number;
  max: number;
  onChange: (value: number | null) => void;
  hint?: ReactNode;
  /** What the empty box says, where an empty box has a meaning of its own. */
  blank?: string;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  // Another value arrived from outside (the server tidied it): show that one.
  useEffect(() => {
    setText((was) => (Number(was) === value && was.trim() !== "" ? was : value === null ? "" : String(value)));
  }, [value]);

  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text}
        placeholder={blank}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          if (next.trim() === "") {
            if (blank !== undefined) onChange(null);
            return;
          }
          const n = Number(next);
          if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, Math.round(n))));
        }}
        onBlur={() => {
          const n = Number(text);
          if (text.trim() === "") setText(blank !== undefined || value === null ? "" : String(value));
          else if (!Number.isFinite(n)) setText(value === null ? "" : String(value));
          else setText(String(Math.min(max, Math.max(min, Math.round(n)))));
        }}
      />
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

/** Yes, no, or whatever the world's own setting says. */
export function WorldOr({ label, value, world, onChange }: { label: string; value: boolean | null; world: boolean; onChange: (value: boolean | null) => void }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select value={value === null ? "" : value ? "yes" : "no"} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value === "yes")}>
        <option value="">As this world has it ({world ? "yes" : "no"})</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    </label>
  );
}

export function Check({ checked, onChange, children, disabled }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** Some of the world's people, ticked. */
export function PeoplePick({
  legend,
  people,
  picked,
  onChange,
  gone,
}: {
  legend: string;
  people: LoreView["people"];
  picked: readonly number[];
  onChange: (ids: number[]) => void;
  /** People who were deleted and can be put back. One who is picked stays picked, unseen. */
  gone?: LoreView["gone"]["people"];
}) {
  const unseen = (gone ?? []).filter((g) => picked.includes(g.id)).map((g) => g.name);
  const kept = unseen.length > 0 && (
    <p className="fine" data-gone>
      Also {listed(unseen)}, deleted for now. The entry keeps {unseen.length === 1 ? "that name" : "those names"} for when {unseen.length === 1 ? "it is" : "they are"} put back.
    </p>
  );
  if (people.length === 0)
    return (
      <>
        <p className="fine">This world has no people yet.</p>
        {kept}
      </>
    );
  return (
    <fieldset className="lore-people">
      <legend className="field-label">{legend}</legend>
      <div className="pick-list">
        {people.map((p) => (
          <label key={p.id} className="pick">
            <input
              type="checkbox"
              checked={picked.includes(p.id)}
              onChange={(e) => onChange(e.target.checked ? [...picked, p.id] : picked.filter((id) => id !== p.id))}
            />
            <span>
              {p.name}
              {p.role === "player" && <small className="muted"> (a player's character)</small>}
            </span>
          </label>
        ))}
      </div>
      {kept}
    </fieldset>
  );
}

/** Where a book is in use: the whole world, some of its stories, some of its people. */
export function LinksPick({ view, links, onChange }: { view: LoreView; links: readonly LoreLink[]; onChange: (links: LoreLink[]) => void }) {
  const has = (l: LoreLink): boolean => links.some((x) => sameLink(x, l));
  const set = (l: LoreLink, on: boolean): void => onChange(on ? [...links.filter((x) => !sameLink(x, l)), l] : links.filter((x) => !sameLink(x, l)));
  const line = (l: LoreLink, name: string, note: string, key: string): ReactNode => (
    <label key={key} className="pick">
      <input type="checkbox" checked={has(l)} onChange={(e) => set(l, e.target.checked)} />
      <span>
        {name}
        <small className="lore-pick-note">{note}</small>
      </span>
    </label>
  );
  return (
    <fieldset className="lore-people">
      <legend className="field-label">Where it is in use</legend>
      <div className="pick-list">
        {line({ kind: "world" }, "The whole world", "Every story in this world.", "world")}
        {view.stories.map((s) => line({ kind: "story", id: s.id }, `The story “${s.title}”`, "Only that story.", `s${s.id}`))}
        {view.people.map((p) => line({ kind: "person", id: p.id }, p.name, "In any story, while they are in the scene.", `p${p.id}`))}
      </div>
      <p className="field-hint">With nothing ticked the book stays on the shelf and nothing in it is told.</p>
    </fieldset>
  );
}
