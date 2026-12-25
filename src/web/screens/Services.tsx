// The part of Settings that lists what Cerberus runs in the background.
//
// Cerberus is one window. The story server, the door for other devices and
// the tunnel have no window of their own, so this is where they can be seen.
// It is only shown at the PC.

import { useCallback, useEffect, useState } from "react";
import type { ServiceState, ServicesView } from "../../shared/services.ts";
import { api, messageOf } from "../api.ts";
import { Notice, Spinner } from "../ui.tsx";

const STATE_WORDS: Record<ServiceState, string> = {
  on: "running",
  off: "off",
  starting: "starting",
  failed: "not working",
};

export function ServicesSection() {
  const [view, setView] = useState<ServicesView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    api
      .services()
      .then((next) => {
        setView(next);
        setError(null);
      })
      .catch((err: unknown) => setError(messageOf(err)));
  }, []);

  useEffect(load, [load]);

  // These parts change by themselves: the tunnel gets its address, a part stops.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!view) {
    return error ? <Notice>{error}</Notice> : <Spinner label="Loading" />;
  }

  const inWindow = view.shell === "window";

  return (
    <div className="card services">
      <p className="muted">
        {inWindow
          ? "Cerberus is this one window. Everything else it runs has no window of its own, starts with it and stops with it. This is all of it."
          : "Cerberus was started the older way: a console window that has to stay open, and this page in your browser. Opened as an app, with Cerberus.bat, it is one window and nothing else. Either way, this is everything it runs."}
      </p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}

      <ul className="services-list">
        {view.services.map((s) => (
          <li key={s.id} data-service={s.id} data-state={s.state}>
            <div className="remote-line">
              <div>
                <b>{s.name}</b> <span className="muted">{s.what}</span>
              </div>
              <span className={s.state === "failed" ? "services-bad" : s.state === "off" ? "muted" : undefined}>{STATE_WORDS[s.state]}</span>
            </div>
            {s.detail && <div className="fine">{s.detail}</div>}
          </li>
        ))}
      </ul>

      {inWindow && (
        <label className="check">
          <input
            type="checkbox"
            checked={view.window.stayForDevices}
            aria-busy={saving}
            onChange={(e) => {
              const before = view;
              const window_ = { ...view.window, stayForDevices: e.target.checked };
              // Shown as chosen at once, and put back if it could not be saved.
              setView({ ...view, window: window_ });
              setSaving(true);
              api
                .setWindow(window_)
                .then(setView)
                .catch((err: unknown) => {
                  setView(before);
                  setError(messageOf(err));
                })
                .finally(() => setSaving(false));
            }}
          />
          <span>
            Keep Cerberus running when I close the window, while other devices can play
            <span className="field-hint" style={{ display: "block" }}>
              It stays as a small icon by the clock, so a phone in the middle of a story is not cut off. Click the icon to open the window again, or right-click it to quit. Switched off, or
              while playing from other devices is off, closing the window stops Cerberus.
            </span>
          </span>
        </label>
      )}
    </div>
  );
}
