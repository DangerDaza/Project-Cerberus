// The one page a device sees before it has signed in.

import { useEffect, useState, type FormEvent } from "react";
import type { DoorInfo } from "../../shared/remote.ts";
import { api, messageOf } from "../api.ts";
import { FullWord } from "../full.tsx";
import { Button, Notice } from "../ui.tsx";

/** "1:05" for sixty-five seconds. */
function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function Login({ door, onSignedIn }: { door: DoorInfo; onSignedIn: () => void }) {
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [shut, setShut] = useState(door.shut);
  // When the next try is allowed, as a clock time, so the countdown stays right if the page sleeps.
  const [waitUntil, setWaitUntil] = useState(() => Date.now() + door.waitSeconds * 1000);
  const [now, setNow] = useState(() => Date.now());

  const waiting = Math.max(0, (waitUntil - now) / 1000);

  useEffect(() => {
    if (waitUntil <= Date.now()) {
      // Already over. Say so, in case the last look at the clock was a moment before it ended.
      setNow(Date.now());
      return;
    }
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= waitUntil) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [waitUntil]);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (busy || waiting > 0 || !password) return;
    setBusy(true);
    setMessage(null);
    api
      .login(password)
      .then((result) => {
        if (result.ok) {
          onSignedIn();
          return;
        }
        setPassword("");
        setMessage(result.message);
        setShut(result.reason === "shut");
        // The clock is read once. Read twice, the two can differ by a moment, and that
        // moment would be shown as a wait that nothing ever counts down.
        const at = Date.now();
        setNow(at);
        setWaitUntil(at + result.waitSeconds * 1000);
      })
      .catch((err: unknown) => setMessage(messageOf(err)))
      .finally(() => setBusy(false));
  };

  return (
    <>
      <main className="page page-alone login">
        <h1>Sign in</h1>
        <p className="muted">This is Cerberus on someone's own PC. To play from this device, type the password that was set there.</p>
        {message && <Notice>{message}</Notice>}
        {shut ? (
          !message && (
            <Notice>Too many wrong passwords. The door is shut. It is opened again at the PC that Cerberus runs on, or from a device that is still signed in.</Notice>
          )
        ) : (
          <form className="login-form" onSubmit={submit}>
            <label className="field">
              <span className="field-label">Password</span>
              <input
                type={shown ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label className="check">
              <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />
              <span>Show what I type</span>
            </label>
            <Button look="primary" type="submit" disabled={busy || waiting > 0 || !password}>
              {busy ? "Checking…" : waiting > 0 ? `Try again in ${clock(waiting)}` : "Sign in"}
            </Button>
          </form>
        )}
        <FullWord />
      </main>
    </>
  );
}
