// The box over the list of parts in Settings, and what it finds. Every part of
// Settings is loaded and only hidden, so the page itself is what is searched:
// a new setting is found without being listed anywhere.

import { useEffect, useState, type RefObject } from "react";
import { ALSO_CALLED, type SettingsGroup } from "./settingsOrder.ts";
import { searchSettings, type FoundSetting, type Setting } from "./settingsSearch.ts";

/** A setting as it stands on the page. */
interface OnPage extends Setting {
  el: HTMLElement;
}

/** The most that is listed at once. */
const MOST = 30;

/** What is never part of a name or a description: what someone typed or can pick, marks beside a name, and what is out of sight. */
const NOT_SAID = "input, select, textarea, .badge, .sr-only, [hidden], dialog";

/** The words of a piece of the page, without what `but` names. */
function said(el: Element, but = ""): string {
  const copy = el.cloneNode(true) as Element;
  for (const out of copy.querySelectorAll(but ? `${NOT_SAID}, ${but}` : NOT_SAID)) out.remove();
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Whose setting it is, where a part has one form for each of several jobs. */
function whose(el: Element): string {
  const card = el.closest(".card");
  const name = card?.querySelector(".conn-name");
  return name && !name.contains(el) ? said(name) : "";
}

function describe(el: HTMLElement): string {
  const hint = el.querySelector(".field-hint") ?? (el.nextElementSibling?.matches(".field-hint, p.muted") ? el.nextElementSibling : null);
  const choices = [...el.querySelectorAll("option")];
  // A long drop-down is a list of models or voices, which says nothing about the setting.
  return [hint ? said(hint) : "", choices.length <= 12 ? choices.map((o) => o.textContent).join(", ") : ""].filter(Boolean).join(" ");
}

/** Every setting on the page, in the order the page has them. */
function settingsOn(page: HTMLElement, groups: SettingsGroup[]): OnPage[] {
  const all: OnPage[] = [];
  for (const [part, word] of groups.flatMap((g) => g.parts)) {
    const section = page.querySelector<HTMLElement>(`#settings-${part}`);
    if (!section) continue;
    const head = section.querySelector("h3");
    const heading = head ? said(head) : "";
    const about = [...section.querySelectorAll("p.muted")].filter((p) => !p.closest("dialog, [hidden]")).map((p) => said(p)).join(" ");
    all.push({ part, name: word, where: "", about, also: `${heading === word ? "" : heading} ${ALSO_CALLED[part] ?? ""}`, whole: true, el: section });
    const seen = new Set([word, heading]);
    for (const el of section.querySelectorAll<HTMLElement>("h4, label, legend, summary, .conn-name, .look-name, button.btn")) {
      const shut = el.closest("dialog, [hidden]");
      if (shut && section.contains(shut)) continue;
      // The same few buttons stand beside every line of a list ("Change", "Delete").
      if (el.matches("button") && el.closest(".card-list")) continue;
      const name = said(el, ".field-hint");
      const of = whose(el);
      const key = `${of}/${name}`;
      if (!name || seen.has(name) || seen.has(key)) continue;
      seen.add(key);
      all.push({ part, name, where: of ? `${word}, ${of}` : word, about: describe(el), also: "", whole: false, el });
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
  el.scrollIntoView({ block: "center" });
  const control = el.matches("button, summary") ? el : el.querySelector<HTMLElement>("input, select, textarea");
  // On a touch screen a box to type in would bring the keyboard up over what was just found.
  const typed = control?.matches("textarea, input:not([type='checkbox'], [type='radio'], [type='range'])");
  if (!(typed && window.matchMedia("(pointer: coarse)").matches)) control?.focus({ preventScroll: true });
  el.setAttribute("data-found-setting", "");
  window.setTimeout(() => el.removeAttribute("data-found-setting"), 2500);
}

export function FoundInSettings({
  looking,
  onLook,
  groups,
  base,
  page,
  onPick,
}: {
  looking: string;
  onLook: (typed: string) => void;
  groups: SettingsGroup[];
  /** The address of Settings, which each part's address begins with. */
  base: string;
  /** Where the parts of Settings are drawn. */
  page: RefObject<HTMLDivElement | null>;
  onPick: (setting: Setting) => void;
}) {
  const [found, setFound] = useState<FoundSetting<OnPage>[]>([]);
  const typed = looking.trim();
  const parts = groups.flatMap((g) => g.parts.map(([id]) => id)).join();

  // The page is read afresh at each letter, and again when a part of it changes: some fill in a moment after Settings opens.
  // `parts` stands for the groups, which are made anew at every draw.
  useEffect(() => {
    const at = page.current;
    if (!typed || !at) {
      setFound([]);
      return;
    }
    const look = (): void => setFound(searchSettings(settingsOn(at, groups), typed));
    look();
    const watch = new MutationObserver(look);
    watch.observe(at, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [typed, parts, page]);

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
