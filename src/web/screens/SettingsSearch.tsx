// The box over the list of sections in Settings, and what it finds. Every
// section of Settings is loaded and only hidden, so the page itself is what is
// searched: a new setting is found without being listed anywhere.

import { useEffect, useState, type RefObject } from "react";
import { ALSO_CALLED, SETTINGS_SECTIONS } from "./settingsOrder.ts";
import { searchSettings, type FoundSetting, type Setting } from "./settingsSearch.ts";

/** A setting as it stands on the page. */
interface OnPage extends Setting {
  el: HTMLElement;
}

/** The most that is listed at once. */
const MOST = 30;

/** What is never part of a name or a description: what someone typed or can pick, marks beside a name, and what is out of sight. */
const NOT_SAID = "input, select, textarea, .badge, .sr-only, [hidden], dialog";

/** The word that opens a row's long text is not part of what the row says. */
const MORE_WORD = ".set-more-word";

/** The words of a piece of the page, without what `but` names. */
function said(el: Element, but = ""): string {
  const copy = el.cloneNode(true) as Element;
  for (const out of copy.querySelectorAll(but ? `${NOT_SAID}, ${but}` : NOT_SAID)) out.remove();
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Whether something inside a part is put away: in a dialog, or under
 * something hidden that belongs to the part. (The section a part is in is
 * hidden too while another is open, and that hides nothing from the search.)
 * A row's long text counts as said while "More" is shut.
 */
function putAway(el: Element, part: Element): boolean {
  const shut = el.closest("dialog, [hidden]");
  if (!shut || !part.contains(shut)) return false;
  return !(shut.matches(".set-more") && (shut === el || el.matches(".set-more *")));
}

/** Whose setting it is, where a part has one form for each of several jobs. */
function whose(el: Element): string {
  const card = el.closest(".card");
  const name = card?.querySelector(".conn-name");
  return name && !name.contains(el) ? said(name) : "";
}

/** The row a name heads: a row of a section, or a job's line in the table. The name itself anywhere else. */
function rowOf(el: HTMLElement): HTMLElement {
  return (el.matches(".set-name") ? el.closest<HTMLElement>(".set-row") : el.matches(".job-name") ? el.closest<HTMLElement>("tr") : null) ?? el;
}

function describe(el: HTMLElement): string {
  const row = rowOf(el);
  if (row !== el) return [...row.querySelectorAll(".set-line, .set-more, .job-does")].map((p) => said(p, MORE_WORD)).join(" ");
  const hint = el.querySelector(".field-hint") ?? (el.nextElementSibling?.matches(".field-hint, p.muted") ? el.nextElementSibling : null);
  const choices = [...el.querySelectorAll("option")];
  // A long drop-down is a list of models or voices, which says nothing about the setting.
  return [hint ? said(hint) : "", choices.length <= 12 ? choices.map((o) => o.textContent).join(", ") : ""].filter(Boolean).join(" ");
}

/** Every setting on the page, in the order the page has them. */
function settingsOn(page: HTMLElement): OnPage[] {
  const all: OnPage[] = [];
  for (const section of SETTINGS_SECTIONS) {
    for (const [part, word] of section.parts) {
      const el = page.querySelector<HTMLElement>(`#settings-${part}`);
      if (!el) continue;
      const head = el.querySelector(".set-name, h3");
      const heading = head ? said(head) : "";
      const about = [...el.querySelectorAll(".set-line, .set-more, p.muted")]
        .filter((p) => !putAway(p, el) && !p.matches(".set-more *"))
        .map((p) => said(p, MORE_WORD))
        .join(" ");
      // A part is found under its section's name, unless the two are one: "Voice" is all of Voice.
      all.push({ part, name: word, where: section.name === word ? "" : section.name, about, also: `${heading === word ? "" : heading} ${ALSO_CALLED[part] ?? ""}`, whole: true, el });
      const seen = new Set([word, heading]);
      for (const el2 of el.querySelectorAll<HTMLElement>(".set-name, .job-name, h4, label, legend, summary, .conn-name, .look-name, button.btn")) {
        if (putAway(el2, el)) continue;
        // A row's name is the label of its switch: one setting, not two.
        if (el2.matches(".set-name label")) continue;
        // A name only a screen reader is told repeats one that is in sight ("Narrator: model" in the table's line for the narrator).
        if (el2.matches(".sr-only")) continue;
        // The same few buttons stand beside every line of a list ("Change", "Delete"), and "More" beside every row.
        if (el2.matches("button") && el2.closest(".card-list")) continue;
        const name = said(el2, ".field-hint");
        const of = whose(el2);
        const key = `${of}/${name}`;
        if (!name || seen.has(name) || seen.has(key)) continue;
        seen.add(key);
        all.push({ part, name, where: of ? `${word}, ${of}` : word === section.name ? word : `${section.name}, ${word}`, about: describe(el2), also: "", whole: false, el: rowOf(el2) });
      }
    }
  }
  return all;
}

/** Bring a setting that was found into sight, with a line round it for a moment and the keyboard on it. */
export function showSetting(setting: Setting): void {
  if (setting.whole) return;
  const { el } = setting as OnPage;
  if (!el.isConnected) return;
  for (let fold = el.closest("details"); fold; fold = fold.parentElement?.closest("details") ?? null) fold.open = true;
  // It stands in a row's long text: "More" is pressed for it, and it is shown once the text has opened.
  const more = el.closest<HTMLElement>(".set-more[hidden]");
  more?.closest(".set-row")?.querySelector<HTMLElement>(`${MORE_WORD}[aria-expanded="false"]`)?.click();
  const show = (): void => {
    if (!el.isConnected) return;
    el.scrollIntoView({ block: "center" });
    const control = el.matches("button, summary") ? el : el.querySelector<HTMLElement>("input, select, textarea");
    // On a touch screen a box to type in would bring the keyboard up over what was just found.
    const typed = control?.matches("textarea, input:not([type='checkbox'], [type='radio'], [type='range'])");
    if (!(typed && window.matchMedia("(pointer: coarse)").matches)) control?.focus({ preventScroll: true });
    el.setAttribute("data-found-setting", "");
    window.setTimeout(() => el.removeAttribute("data-found-setting"), 2500);
  };
  if (more) window.setTimeout(show, 0);
  else show();
}

export function FoundInSettings({
  looking,
  onLook,
  base,
  page,
  onPick,
}: {
  looking: string;
  onLook: (typed: string) => void;
  /** The address of Settings, which each part's address begins with. */
  base: string;
  /** Where the sections of Settings are drawn. */
  page: RefObject<HTMLElement | null>;
  onPick: (setting: Setting) => void;
}) {
  const [found, setFound] = useState<FoundSetting<OnPage>[]>([]);
  const typed = looking.trim();

  // The page is read afresh at each letter, and again when a part of it changes: some fill in a moment after Settings opens.
  useEffect(() => {
    const at = page.current;
    if (!typed || !at) {
      setFound([]);
      return;
    }
    const look = (): void => setFound(searchSettings(settingsOn(at), typed));
    look();
    const watch = new MutationObserver(look);
    watch.observe(at, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [typed, page]);

  return (
    <search className="settings-search">
      <input
        type="search"
        aria-label="Search settings"
        placeholder="Search settings"
        value={looking}
        maxLength={100}
        autoComplete="off"
        onChange={(e) => onLook(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && looking) {
            e.preventDefault();
            onLook("");
          }
          const first = found[0]?.setting;
          if (e.key === "Enter" && first) {
            onPick(first);
            window.location.hash = `${base}/${first.part}`;
          }
        }}
      />
      <p className="sr-only" role="status">
        {typed && (found.length === 0 ? "Nothing found" : `${found.length} found`)}
      </p>
      {typed && found.length === 0 && <p className="muted">Nothing in Settings matches that. Try another word for it.</p>}
      {found.length > 0 && (
        <nav className="settings-found" aria-label="Found in Settings">
          {found.slice(0, MOST).map(({ setting, why }, i) => (
            <a key={i} href={`${base}/${setting.part}`} onClick={(e) => !(e.ctrlKey || e.metaKey || e.shiftKey) && onPick(setting)}>
              <span>{setting.name}</span>
              {setting.where && <span className="settings-found-where">{setting.where}</span>}
              {why && <span className="settings-found-why">{why}</span>}
            </a>
          ))}
          {found.length > MOST && <p className="fine">{found.length - MOST} more. Another word would narrow it down.</p>}
        </nav>
      )}
    </search>
  );
}
