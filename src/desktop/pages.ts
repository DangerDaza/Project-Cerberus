// The pages the window shows by itself: while Cerberus is starting, when it
// could not, and when the code has been updated and wants packages fetched.
// Everything else in the window is Cerberus's own screen.
//
// They are plain pages with no script. A link on them goes to a made-up
// address under ACTIONS, which the window catches before anything is loaded.

/** No such site exists; the window never lets a page go there. */
export const ACTIONS = "https://window.cerberus.invalid/";
export type PageAction = "again" | "quit" | "log" | "fetch" | "old";
const ACTION_WORDS: readonly PageAction[] = ["again", "quit", "log", "fetch", "old"];

export function actionOf(url: string): PageAction | null {
  if (!url.startsWith(ACTIONS)) return null;
  const word = url.slice(ACTIONS.length).replace(/[?#].*$/, "");
  return ACTION_WORDS.find((known) => known === word) ?? null;
}

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// The look of the app itself: white words on black, grey for what is there
// if you want it, an underline for what does something.
const STYLE = `
  html, body { height: 100%; margin: 0; background: #000; color: #e2e2e2; }
  body { display: flex; align-items: center; justify-content: center;
         font: 16px/1.6 "Instrument Sans Variable", "Segoe UI", system-ui, sans-serif; }
  main { max-width: 620px; padding: 32px; }
  h1 { font-size: 20px; font-weight: 500; margin: 0 0 12px; }
  p { margin: 0 0 14px; }
  .grey { color: #8e8e8e; }
  a { color: #e2e2e2; text-decoration: underline; text-underline-offset: 3px; margin-right: 22px; }
  pre { color: #8e8e8e; font: 12px/1.5 ui-monospace, Consolas, monospace; white-space: pre-wrap;
        word-break: break-word; max-height: 220px; overflow: auto; margin: 0 0 18px; }
`;

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`;
}

export function startingPage(what = "Starting"): string {
  return page("Cerberus", `<p class="grey" role="status">${esc(what)}</p>`);
}

export function failedPage(input: { message: string; lines: string[]; logFile: string }): string {
  const lines = input.lines.length ? `<pre>${esc(input.lines.join("\n"))}</pre>` : "";
  return page(
    "Cerberus",
    `<h1>Cerberus could not start</h1>
     <p>${esc(input.message)}</p>
     ${lines}
     <p><a href="${ACTIONS}again">Try again</a><a href="${ACTIONS}log">Show the log file</a><a href="${ACTIONS}quit">Quit</a></p>
     <p class="grey">Your worlds are not touched by this. The log is kept in ${esc(input.logFile)}</p>`,
  );
}

/**
 * The code was updated and wants different packages. Fetching them replaces
 * the window's own program, so the window cannot do it while it is open.
 */
export function needsPackagesPage(input: { canFetch: boolean }): string {
  const how = input.canFetch
    ? `<p><a href="${ACTIONS}fetch">Fetch them now</a><a href="${ACTIONS}old">Not now</a><a href="${ACTIONS}quit">Quit</a></p>
       <p class="grey">Fetching closes this window, shows a console for about a minute while it works, and opens Cerberus again by itself. "Not now" opens the version from before the update.</p>`
    : `<p>Close this window and run <code>node scripts/app.mjs</code> once.</p>
       <p><a href="${ACTIONS}old">Not now</a><a href="${ACTIONS}quit">Quit</a></p>
       <p class="grey">"Not now" opens the version from before the update.</p>`;
  return page(
    "Cerberus",
    `<h1>Cerberus has been updated</h1>
     <p>The new version needs parts that are not on this PC yet. Fetching them replaces the window's own program, which cannot be done while the window is open.</p>
     ${how}`,
  );
}

export function asUrl(html: string): string {
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
