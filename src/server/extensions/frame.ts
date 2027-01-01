// The page an extension runs in: a frame closed off from the rest.
//
// The browser is told to treat it as a page from nowhere ("sandbox"), so it
// has no cookie, no storage and no way into the Cerberus page round it, and
// every address of Cerberus refuses it. Its rules allow it no connection at
// all: no request, no picture from outside, no frame, no form. The page round
// it may only show frames of Cerberus's own, so this one can't be sent off to
// another site with something in the address. What is left is to speak to the
// page with messages, and the page answers only what the player agreed to.

/** Sent with the frame, in place of the rules every other page has. */
export const FRAME_RULES = [
  "sandbox allow-scripts",
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "media-src data: blob:",
  "connect-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "webrtc 'block'",
  "frame-ancestors 'self'",
].join("; ");

/** What an extension's code finds waiting for it. Plain script: it is sent as it is written here. */
const BRIDGE = `(() => {
  // The one way to a network that page rules don't cover in every browser.
  for (const k of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "WebTransport"]) {
    try { Object.defineProperty(window, k, { value: undefined, writable: false, configurable: false }); } catch {}
  }
  const hooks = new Map();
  const waiting = new Map();
  let last = 0;
  const post = (m) => parent.postMessage({ cerberus: 1, ...m }, "*");
  const call = (what, data) => new Promise((done, fail) => {
    const id = ++last;
    waiting.set(id, { done, fail });
    post({ call: what, id, data });
  });
  addEventListener("message", async (e) => {
    if (e.source !== parent || !e.data || e.data.cerberus !== 1) return;
    const m = e.data;
    if (m.answer !== undefined) {
      const w = waiting.get(m.answer);
      waiting.delete(m.answer);
      if (w) m.problem ? w.fail(new Error(m.problem)) : w.done(m.data);
      return;
    }
    if (m.look) for (const k of ["ground", "ink", "quiet", "edge", "accent"]) document.documentElement.style.setProperty("--" + k, String(m.look[k] ?? ""));
    if (!m.hook) return;
    let data = m.data;
    for (const fn of hooks.get(m.hook) ?? []) {
      try {
        const back = await fn(data);
        if (m.hook === "send" && back && typeof back === "object") data = { ...data, ...back };
      } catch (err) { console.error(err); }
    }
    if (m.id) post({ heard: m.id, data });
  });
  window.cerberus = Object.freeze({
    on: (hook, fn) => { hooks.set(hook, [...(hooks.get(hook) ?? []), fn]); },
    story: () => call("story"),
    ask: (request) => call("ask", typeof request === "string" ? { text: request } : request),
    save: (value) => call("save", value),
    load: () => call("load"),
  });
  addEventListener("load", () => post({ ready: true }));
})();`;

/** Code as it can stand inside a page: the two things that would end the script early are written another way that means the same. */
const inScript = (code: string): string => code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
const inStyle = (css: string): string => css.replace(/<\/(style)/gi, "<\\/$1");

export function framePage(code: string, style: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Extension</title>
<style>:root{--ground:#000;--ink:#e2e2e2;--quiet:#8e8e8e;--edge:#5c5c5c;--accent:#ff4a36}
html{background:var(--ground)}body{margin:0;padding:12px;font:16px/1.5 system-ui,sans-serif;color:var(--ink)}a{color:inherit}
button,input,select,textarea{font:inherit;color:inherit;background:none;border:1px solid var(--edge);padding:6px 12px}button{cursor:pointer}option{background:var(--ground)}</style>
<style>${inStyle(style)}</style>
<script>${BRIDGE}</script></head><body>
<script>${inScript(code)}</script>
</body></html>`;
}
