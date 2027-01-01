// The look that is chosen on this PC, and the themes made or brought in here.
//
// Both are kept with the PC's other settings, so every device that plays
// from this PC gets the same look. The server also writes the chosen theme
// into the page itself as it hands it out, so the page arrives already in
// its theme and never shows another one first.

import { BLOCK, shipped, themeOf, THEMES } from "../shared/theme-list.ts";
import { checkTheme, fromThemeFile, hasStop, isDark, isOwnId, MOST_OWN, newOwnId, readTheme, themeCss, toThemeFile, type LookState, type Theme, type ThemeFile } from "../shared/themes.ts";
import type { AppDb } from "./db/appdb.ts";
import { UserError } from "./errors.ts";

const CHOSEN = "look.chosen";
const OWN = "look.own";
/** Set once the themes made here before pictures were in colour have been given colour too. */
const COLOURED = "look.coloured";

export class Look {
  private readonly app: AppDb;

  constructor(app: AppDb) {
    this.app = app;
    this.colourOnce();
  }

  /**
   * Every theme made here before pictures were in colour says "grey", because
   * the theme it was made from did, not because anybody picked it. Those are
   * turned to colour, once. Greys picked after that stay.
   */
  private colourOnce(): void {
    if (this.app.getSetting<unknown>(COLOURED, false) === true) return;
    const stored = this.app.getSetting<unknown>(OWN, []);
    if (Array.isArray(stored) && stored.length > 0) {
      this.app.setSetting(
        OWN,
        stored.map((raw: unknown) => (typeof raw === "object" && raw !== null && !Array.isArray(raw) ? { ...raw, pictures: "colour" } : raw)),
      );
    }
    this.app.setSetting(COLOURED, true);
  }

  /** The themes made here, each read afresh, so that nothing an older Cerberus saved can be drawn from unchecked. */
  private own(): Theme[] {
    const stored = this.app.getSetting<unknown>(OWN, []);
    if (!Array.isArray(stored)) return [];
    const out: Theme[] = [];
    for (const raw of stored) {
      const read = readTheme(raw);
      if (read.ok && isOwnId(read.theme.id) && !out.some((t) => t.id === read.theme.id)) out.push(read.theme);
    }
    return out.slice(0, MOST_OWN);
  }

  state(): LookState {
    const own = this.own();
    const chosen = this.app.getSetting<unknown>(CHOSEN, BLOCK.id);
    const id = typeof chosen === "string" ? chosen : BLOCK.id;
    return { chosen: themeOf({ chosen: id, own }).id, own };
  }

  /** The theme that is on. */
  theme(): Theme {
    return themeOf(this.state());
  }

  find(id: string): Theme | undefined {
    return shipped(id) ?? this.own().find((t) => t.id === id);
  }

  choose(id: string): void {
    if (!this.find(id)) throw new UserError("That theme isn't here any more.", 404);
    this.app.setSetting(CHOSEN, id);
  }

  /**
   * Keep a theme somebody made or changed. With the id of one that is
   * already here it takes that one's place; otherwise it joins the list
   * under a new id. One that cannot be read on screen is refused, with the
   * reason.
   */
  save(raw: unknown): Theme {
    const read = readTheme(raw);
    if (!read.ok) throw new UserError(read.error);
    return this.keep(read.theme);
  }

  /** Bring one in from the text of a file. It always joins the list as a new one. */
  bringIn(text: string): Theme {
    const read = fromThemeFile(text);
    if (!read.ok) throw new UserError(read.error);
    return this.keep(read.theme);
  }

  private keep(theme: Theme): Theme {
    const stops = checkTheme(theme).filter((p) => p.level === "stop");
    if (hasStop(stops)) throw new UserError(`That theme can't be used as it is. ${stops[0]!.text}`);
    const own = this.own();
    const at = own.findIndex((t) => t.id === theme.id);
    const taken = (name: string): boolean => THEMES.some((t) => t.name === name) || own.some((t, i) => i !== at && t.name === name);
    // Two themes of one name could not be told apart in the list.
    let name = theme.name;
    for (let n = 2; taken(name); n++) name = `${theme.name.slice(0, 36)} ${n}`;
    if (at >= 0) {
      const kept: Theme = { ...theme, name };
      own[at] = kept;
      this.app.setSetting(OWN, own);
      return kept;
    }
    if (own.length >= MOST_OWN) throw new UserError(`Cerberus keeps ${MOST_OWN} themes of your own. Delete one to make room.`);
    let id = newOwnId();
    while (own.some((t) => t.id === id)) id = newOwnId();
    const kept: Theme = { ...theme, id, name };
    this.app.setSetting(OWN, [...own, kept]);
    return kept;
  }

  /** Delete one that was made here. If it was the one that is on, the one Cerberus starts with is on again. */
  remove(id: string): void {
    if (shipped(id)) throw new UserError("The themes that come with Cerberus can't be deleted.");
    const own = this.own();
    if (!own.some((t) => t.id === id)) throw new UserError("That theme isn't here any more.", 404);
    this.app.setSetting(
      OWN,
      own.filter((t) => t.id !== id),
    );
    if (this.app.getSetting<unknown>(CHOSEN, BLOCK.id) === id) this.app.setSetting(CHOSEN, BLOCK.id);
  }

  /** Any theme as the file it is saved in. */
  file(id: string): { theme: Theme; file: ThemeFile } {
    const theme = this.find(id);
    if (!theme) throw new UserError("That theme isn't here any more.", 404);
    return { theme, file: toThemeFile(theme) };
  }

  /** The page as it is handed out: already in the theme that is on. */
  page(html: string): string {
    return themedPage(html, this.theme());
  }

  /** What a phone is told about Cerberus as an app, with the ground of the theme that is on behind its bar and its first moment. */
  manifest(text: string): string {
    const { ground } = this.theme();
    return JSON.stringify({ ...(JSON.parse(text) as object), background_color: ground, theme_color: ground });
  }
}

/**
 * The screen's one page with a theme written into it: its name and its dress on the page,
 * whether it is dark or light for the browser's own parts, and one rule that
 * sets every name the stylesheet draws from. Everything written here is made
 * by `themeCss` from checked colours and numbers, and the name is a theme's
 * id, so nothing a person typed reaches the page as it was typed.
 */
export function themedPage(html: string, theme: Theme): string {
  const id = /^[a-z0-9-]{1,40}$/.test(theme.id) ? theme.id : "black";
  const scheme = isDark(theme) ? "dark" : "light";
  // A "<" can only be here if something upstream went wrong. It never ends the style early.
  const css = themeCss(theme).replace(/</g, "\\3c ");
  let out = html.replace(/<html\b([^>]*)>/i, (_all, rest: string) => `<html${rest.replace(/\sdata-(theme|dress)="[^"]*"/g, "")} data-theme="${id}" data-dress="${theme.dress}">`);
  out = out.replace(/(<meta\s+name="color-scheme"\s+content=")[^"]*(")/i, `$1${scheme}$2`);
  out = out.replace(/(<meta\s+name="theme-color"\s+content=")[^"]*(")/i, `$1${theme.ground}$2`);
  const style = `<style id="theme">${css}</style>`;
  return out.includes("</head>") ? out.replace("</head>", `${style}</head>`) : out;
}
