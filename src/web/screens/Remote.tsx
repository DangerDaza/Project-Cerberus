// The part of Settings about playing from other devices. It is only shown at
// the PC: everything about the door is decided there.

import { useCallback, useEffect, useState } from "react";
import type { RemoteEvent, RemoteStatus } from "../../shared/remote.ts";
import { api, messageOf } from "../api.ts";
import { ago } from "../lib.ts";
import { Button, Field, Notice, Spinner } from "../ui.tsx";

function eventWords(e: RemoteEvent): string {
  const who = e.device || "A device";
  switch (e.kind) {
    case "signed_in":
      return `${who} signed in`;
    case "signed_out":
      return `${who} was signed out`;
    case "wrong":
      return `Wrong password from ${who.replace(/^A /, "a ")}`;
    case "locked":
      return `Wrong password from ${who.replace(/^A /, "a ")}: a wait began`;
    case "shut":
      return "Too many wrong passwords: the door shut";
    case "reopened":
      return "The door was opened again here";
    case "password":
      return "A new password was set";
    case "on":
      return "Switched on";
    case "off":
      return "Switched off";
  }
}

function waitWords(seconds: number): string {
  if (seconds >= 3600) return "about an hour";
  if (seconds >= 120) return `about ${Math.ceil(seconds / 60)} minutes`;
  if (seconds >= 60) return "about a minute";
  return `${Math.max(1, Math.ceil(seconds))} seconds`;
}

export function RemoteSection() {
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [password, setPassword] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    api
      .remote()
      .then(setStatus)
      .catch((err: unknown) => setError(messageOf(err)));
  }, []);

  useEffect(load, [load]);

  // While the door is open, things change without anyone pressing anything here:
  // the tunnel gets its address, a device signs in, someone guesses wrong.
  const on = status?.on ?? false;
  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [on, load]);

  const run = (request: () => Promise<RemoteStatus>, after?: () => void): void => {
    setBusy(true);
    setError(null);
    request()
      .then((next) => {
        setStatus(next);
        after?.();
      })
      .catch((err: unknown) => setError(messageOf(err)))
      .finally(() => setBusy(false));
  };

  if (!status) {
    return error ? <Notice>{error}</Notice> : <Spinner label="Loading" />;
  }

  const tunnel = status.tunnel;
  const showForm = !status.hasPassword || changing;

  return (
    <div className="card remote">
      <p className="muted">
        Cerberus stays on this PC, and so do your keys and your worlds. Switched on, it can also be opened from a phone or another computer through a tunnel from Cloudflare. Anyone who finds
        the address is asked for the password below before they see anything.
      </p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}

      {showForm ? (
        <form
          className="remote-form"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => api.setRemotePassword(password),
              () => {
                setPassword("");
                setChanging(false);
              },
            );
          }}
        >
          <Field
            label={status.hasPassword ? "New password" : "Password for other devices"}
            hint={`At least ${status.passwordMin} characters. Any characters will do; length is what counts. Keep it somewhere safe now: Cerberus cannot show it again.${
              status.hasPassword ? " Every device that is signed in will have to sign in again." : ""
            }`}
          >
            <input
              type="text"
              name="remote-password"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <div className="row">
            <Button look="primary" type="submit" disabled={busy || password.length === 0}>
              Set this password
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                api
                  .suggestPassword()
                  .then((made) => setPassword(made.password))
                  .catch((err: unknown) => setError(messageOf(err)));
              }}
            >
              Make one for me
            </Button>
            {changing && (
              <Button
                onClick={() => {
                  setChanging(false);
                  setPassword("");
                }}
              >
                Keep the old one
              </Button>
            )}
          </div>
        </form>
      ) : (
        <div className="remote-line">
          <div>
            <b>Password:</b> set <span className="muted">(saved in a form it cannot be read back from)</span>
          </div>
          <Button small onClick={() => setChanging(true)}>
            Change the password
          </Button>
        </div>
      )}

      {status.hasPassword && (
        <div className="remote-line">
          <div>
            <b>Other devices:</b> {status.on ? "let in, with the password" : "not let in"}
          </div>
          {status.on ? (
            <Button small look="danger" disabled={busy} onClick={() => run(api.remoteOff)}>
              Switch off
            </Button>
          ) : (
            <Button small look="primary" disabled={busy} onClick={() => run(api.remoteOn)}>
              Switch on
            </Button>
          )}
        </div>
      )}

      {status.on && status.doorProblem && <Notice>{status.doorProblem}</Notice>}

      {status.on && !status.doorProblem && (
        <div className="remote-address">
          <div className="field-label">The address to open on the other device</div>
          {tunnel.state === "on" && (
            <>
              <div className="remote-address-line">
                <code data-testid="remote-address">{tunnel.address}</code>
                <Button
                  small
                  icon="copy"
                  onClick={() => {
                    void navigator.clipboard.writeText(tunnel.address).then(() => {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 2000);
                    });
                  }}
                >
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <p className="fine">
                It is a new address every time the tunnel starts, so send it to your phone before you leave the PC. It stops working when Cerberus is closed or switched off here.
              </p>
            </>
          )}
          {tunnel.state === "starting" && (
            <div className="row muted">
              <Spinner label="Starting the tunnel" /> Asking Cloudflare for an address…
            </div>
          )}
          {(tunnel.state === "missing" || tunnel.state === "failed" || tunnel.state === "off") && (
            <>
              <Notice kind={tunnel.state === "missing" ? "info" : "error"}>
                <p>{tunnel.problem || "The tunnel is not running."}</p>
                {tunnel.state === "missing" && (
                  <ol className="remote-steps">
                    <li>
                      Open Cloudflare's downloads page for cloudflared:{" "}
                      <a href="https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/" target="_blank" rel="noreferrer">
                        developers.cloudflare.com
                      </a>
                      .
                    </li>
                    <li>Under Windows, get the 64-bit installer (the .msi file) and run it.</li>
                    <li>Come back here and press Try the tunnel again. If it is still not found, close Cerberus and start it again.</li>
                  </ol>
                )}
              </Notice>
              <div className="row">
                <Button small icon="again" disabled={busy} onClick={() => run(api.remoteTunnel)}>
                  Try the tunnel again
                </Button>
              </div>
            </>
          )}
          <p className="fine">
            On this PC itself, the same door answers at <code>http://localhost:{status.port}</code>, which is a way to see what another device sees.
          </p>
        </div>
      )}

      {status.hasPassword && (status.shut || status.waitSeconds > 0 || status.wrong > 0) && (
        <Notice kind={status.shut || status.waitSeconds > 0 ? "error" : "info"}>
          <p>
            {status.shut
              ? `${status.wrong} wrong passwords in a row. The door has shut: nobody can sign in, even with the right password, until you open it again here.`
              : status.waitSeconds > 0
                ? `${status.wrong} wrong passwords in a row. Nobody can try again for ${waitWords(status.waitSeconds)}. At ${status.shutAt} the door shuts.`
                : `${status.wrong} wrong ${status.wrong === 1 ? "password" : "passwords"} in a row. At ${status.freeTries} a wait begins.`}
          </p>
          <p style={{ marginTop: "0.5rem" }}>
            <Button small disabled={busy} onClick={() => run(api.remoteReopen)}>
              {status.shut ? "Open the door again" : "Forget the wrong tries"}
            </Button>
          </p>
        </Notice>
      )}

      {status.devices.length > 0 && (
        <div className="remote-list">
          <div className="field-label">Signed in now</div>
          <ul>
            {status.devices.map((d) => (
              <li key={d.id}>
                <span>
                  <b>{d.device}</b> <span className="muted">since {ago(d.since)}, last here {ago(d.seen)}</span>
                </span>
                <Button small disabled={busy} onClick={() => run(() => api.remoteSignOut(d.id))}>
                  Sign out
                </Button>
              </li>
            ))}
          </ul>
          {status.devices.length > 1 && (
            <Button small disabled={busy} onClick={() => run(() => api.remoteSignOut())}>
              Sign out every device
            </Button>
          )}
        </div>
      )}

      {status.events.length > 0 && (
        <details className="remote-list">
          <summary>What has happened at the door</summary>
          <ul>
            {status.events.slice(0, 12).map((e, i) => (
              <li key={`${e.at}:${i}`}>
                <span>{eventWords(e)}</span>
                <span className="muted">{ago(e.at)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <details className="remote-list">
        <summary>How it is kept safe, and what it cannot do</summary>
        <ul className="remote-notes">
          <li>Keys never leave this PC. Another device is told that an AI is connected, not its key or where it points, and connections can only be changed here.</li>
          <li>
            {status.freeTries} wrong passwords in a row start a wait of a minute. Each one after that doubles the wait, up to an hour. At {status.shutAt} the door shuts until you open it here.
          </li>
          <li>A device stays signed in for a week without use, and a month at most.</li>
          <li>A reply is written on this PC, so it finishes even if the phone locks or loses its signal. The phone shows it when it comes back.</li>
          <li>Cloudflare's free tunnel has no promise of staying up and gives a new address at every start. Cloudflare means it for trying things out, not for a public site.</li>
        </ul>
      </details>
    </div>
  );
}
