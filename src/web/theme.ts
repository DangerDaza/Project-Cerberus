// Putting a theme on the page. The server sends the page already in the theme
// that is on; from then on, this is what changes it, at once and without
// loading anything again.

import { isDark, themeCss, type Theme } from "../shared/themes.ts";
import { applyComfort } from "./comfort.ts";

const STYLE_ID = "theme";

function meta(name: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.name = name;
    document.head.append(el);
  }
  if (el.content !== content) el.content = content;
}

/** Draw every screen in this theme from now on. */
export function applyTheme(theme: Theme): void {
  let style = document.getElementById(STYLE_ID);
  if (!(style instanceof HTMLStyleElement)) {
    style?.remove();
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.append(style);
  }
  const css = themeCss(theme);
  if (style.textContent !== css) style.textContent = css;
  document.documentElement.dataset.theme = theme.id || "draft";
  document.documentElement.dataset.dress = theme.dress;
  // The browser's own parts (scroll bars, the bar round the page on a phone) follow the theme too.
  meta("color-scheme", isDark(theme) ? "dark" : "light");
  meta("theme-color", theme.ground);
  // Comfort is worked out from the theme's own sizes, so it is laid over the new one.
  applyComfort();
}
