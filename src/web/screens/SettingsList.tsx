// The list down the left of Settings: the way back, the search, and the
// sections in two halves, what is set for one world and what holds for every
// world. It stands where the app's own words stand on other pages. On a
// narrow screen it is a page of its own.

import type { RefObject } from "react";
import type { WorldSummary } from "../../shared/types.ts";
import { href, useApp } from "../App.tsx";
import { placeBeforeSettings, storyBefore } from "../guide/from.ts";
import { SETTINGS_HALVES, SETTINGS_SECTIONS } from "./settingsOrder.ts";
import { FoundInSettings } from "./SettingsSearch.tsx";
import type { Setting } from "./settingsSearch.ts";
import { SettingsWorld } from "./SettingsWorld.tsx";

/** Where the first line of the list leads: the place Settings was opened from, as far as it is known. */
export function wayBack(): { to: string; word: string } {
  const story = storyBefore();
  if (story) return { to: href.story(story.worldId, story.storyId), word: "Back to the story" };
  const before = placeBeforeSettings();
  if (/^#\/world\/[^/]+/.test(before)) return { to: before, word: "Back to the world" };
  if (/^#\/rulebook(\/|$)/.test(before)) return { to: before, word: "Back to the Rule book" };
  if (before === href.intro()) return { to: before, word: "Back to the front page" };
  return { to: href.worlds(), word: "Back to Worlds" };
}

export function SettingsList({
  shown,
  worlds,
  looking,
  onLook,
  page,
  onPick,
  onCopied,
}: {
  /** The section whose page is beside the list, or null where the list is a page by itself. */
  shown: string | null;
  worlds: WorldSummary[];
  /** What is being looked for. It stays while a section it found is open, so the next find is a press away. */
  looking: string;
  onLook: (typed: string) => void;
  /** Where the sections are drawn: the search reads the page itself. */
  page: RefObject<HTMLElement | null>;
  onPick: (setting: Setting) => void;
  onCopied: () => void;
}) {
  const { app } = useApp();
  const away = app.door === "outside";
  const base = href.settings();
  const back = wayBack();
  return (
    <>
      {/* Where the list is a page by itself it is the page's heading too, for whoever is read to: the window is named after it, and the keyboard taken to it. */}
      {shown === null && <h1 className="sr-only">Settings</h1>}
      <a className="settings-way-back" href={back.to}>
        {back.word}
      </a>
      <FoundInSettings looking={looking} onLook={onLook} base={base} page={page} onPick={onPick} />
      <nav className="settings-sections" aria-label="Sections of Settings" hidden={looking.trim() !== ""}>
        {SETTINGS_HALVES.map(([half, name]) => {
          // With no world yet, what is set here is what a world begins with.
          const called = half === "world" && !app.settingsOf ? "How stories are told" : name;
          return (
            <div key={half} className="frame-words settings-half" role="group" aria-label={called} data-half={half}>
              {/* The group is named by its label. The page beside the list has the one heading, so this is not a second. */}
              <p className="settings-half-name" aria-hidden="true">
                {called}
              </p>
              {half === "world" && <SettingsWorld worlds={worlds} onCopied={onCopied} />}
              {SETTINGS_SECTIONS.filter((s) => s.of === half).map((s) => (
                <a key={s.id} href={`${base}/${s.id}`} aria-current={s.id === shown ? "page" : undefined} data-section={s.id}>
                  {s.name}
                  {/* An open door is never out of sight: the word says so, here as in the app's own list. */}
                  {s.id === "phone" && app.phoneLink && <small>on</small>}
                </a>
              ))}
            </div>
          );
        })}
      </nav>
      <p className="fine settings-kept">
        {away ? "All of it is saved on the PC Cerberus runs on. Nothing is kept on this device." : "All of it is saved on this PC, in the Cerberus data folder."} Cerberus {app.version}. Working title.
      </p>
    </>
  );
}
